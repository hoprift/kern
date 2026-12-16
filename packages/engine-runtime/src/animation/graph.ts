// Animation state machine (M13): pure logic, no three.js. It owns the clip
// times and blend weights; a renderer adapter (AnimationMixer) only applies
// them. Deterministic for a given sequence of (dt, params).

export type Params = Record<string, number>;

export interface Condition {
  param: string;
  op: '<' | '<=' | '>' | '>=' | '==' | '!=';
  value: number;
}

export interface StateDef {
  id: string;
  clip: string;
  loop: boolean;
  /** Playback rate = clamp(params[param] / ref, min, max); default 1. */
  speed?: { param: string; ref: number; min: number; max: number };
  /** Named markers in clip time (s), e.g. footsteps. */
  events?: { time: number; name: string }[];
}

export interface TransitionDef {
  /** Source state id, or '*' for any state except `to`. */
  from: string;
  to: string;
  /** All must hold. */
  when?: Condition[];
  /** Only after a one-shot clip reached its end. */
  finished?: boolean;
  /** Crossfade time (s). */
  duration: number;
}

export interface GraphDef {
  initial: string;
  states: StateDef[];
  /** Checked in order; the first that matches wins. */
  transitions: TransitionDef[];
}

export interface ClipInfo {
  name: string;
  duration: number;
}

/** One playing clip with its weight, for the adapter. */
export interface Layer {
  state: string;
  clip: string;
  time: number;
  weight: number;
  timeScale: number;
}

export interface FiredEvent {
  state: string;
  name: string;
}

interface Entry {
  def: StateDef;
  duration: number;
  time: number;
  weight: number;
  timeScale: number;
}

const ops: Record<Condition['op'], (a: number, b: number) => boolean> = {
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b,
  '>=': (a, b) => a >= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b,
};

export class AnimationGraph {
  readonly def: GraphDef;
  private readonly states = new Map<string, StateDef>();
  private readonly durations = new Map<string, number>();
  private entries: Entry[] = [];
  private fade = { from: 1, duration: 0, elapsed: 0 };
  /** Id of the state that is (fading) in. */
  current: string;
  /** Seconds spent in `current`. */
  stateTime = 0;
  /** Set to force a state from outside (transition preview). */
  private forced: { to: string; duration: number } | null = null;

  constructor(def: GraphDef, clips: ClipInfo[]) {
    const problems = validateGraph(def, clips);
    if (problems.length) throw new Error(problems.join('; '));
    this.def = def;
    for (const s of def.states) this.states.set(s.id, s);
    for (const c of clips) this.durations.set(c.name, c.duration);
    this.current = def.initial;
    this.entries = [this.entry(def.initial, 1)];
  }

  private entry(id: string, weight: number): Entry {
    const def = this.states.get(id)!;
    return { def, duration: this.durations.get(def.clip)!, time: 0, weight, timeScale: 1 };
  }

  get finished(): boolean {
    const e = this.entries[this.entries.length - 1];
    return !e.def.loop && e.time >= e.duration - 1e-6;
  }

  /** Crossfades to `to` on the next update, regardless of conditions. */
  play(to: string, duration = 0.2): void {
    if (!this.states.has(to)) throw new Error(`ANIM_STATE_UNKNOWN: ${to}`);
    this.forced = { to, duration };
  }

  private transitionTo(to: string, duration: number): void {
    const fresh = this.entry(to, duration > 0 ? 0 : 1);
    if (duration <= 0) this.entries = [];
    // Remember each old layer's weight at the start of the fade.
    for (const e of this.entries) (e as Entry & { start?: number }).start = e.weight;
    this.entries.push(fresh);
    this.fade = { from: 0, duration, elapsed: 0 };
    this.current = to;
    this.stateTime = 0;
  }

  /** Advances by dt; returns events fired in this step. */
  update(dt: number, params: Params): FiredEvent[] {
    const fired: FiredEvent[] = [];
    if (this.forced) {
      this.transitionTo(this.forced.to, this.forced.duration);
      this.forced = null;
    } else {
      for (const t of this.def.transitions) {
        if (t.to === this.current) continue;
        if (t.from !== '*' && t.from !== this.current) continue;
        if (t.finished && !this.finished) continue;
        if (t.when && !t.when.every((c) => ops[c.op](params[c.param] ?? 0, c.value))) continue;
        this.transitionTo(t.to, t.duration);
        break;
      }
    }
    // Weights: the newest entry fades in linearly, older ones scale out.
    const f = this.fade;
    f.elapsed += dt;
    const k = f.duration > 0 ? Math.min(1, f.elapsed / f.duration) : 1;
    const top = this.entries[this.entries.length - 1];
    top.weight = k;
    for (const e of this.entries) if (e !== top) e.weight = ((e as Entry & { start?: number }).start ?? e.weight) * (1 - k);
    if (k >= 1) this.entries = [top];
    // Times and events.
    for (const e of this.entries) {
      const s = e.def.speed;
      e.timeScale = s ? Math.min(s.max, Math.max(s.min, (params[s.param] ?? 0) / s.ref)) : 1;
      const before = e.time;
      let after = before + dt * e.timeScale;
      let wrapped = false;
      if (e.def.loop && e.duration > 0) {
        if (after >= e.duration) {
          after %= e.duration;
          wrapped = true;
        }
      } else after = Math.min(after, e.duration);
      e.time = after;
      if (e === top && e.def.events) {
        for (const ev of e.def.events) {
          const hit = wrapped
            ? ev.time >= before || ev.time < after
            : ev.time >= before && (ev.time < after || (after >= e.duration && before < e.duration && ev.time <= e.duration));
          if (hit) fired.push({ state: e.def.id, name: ev.name });
        }
      }
    }
    this.stateTime += dt;
    return fired;
  }

  /** Active clips with weights summing to 1 (newest last). */
  layers(): Layer[] {
    return this.entries.map((e) => ({ state: e.def.id, clip: e.def.clip, time: e.time, weight: e.weight, timeScale: e.timeScale }));
  }
}

/** Problems with a graph against the available clips (codes `ANIM_*`). */
export function validateGraph(def: GraphDef, clips: ClipInfo[]): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const clipNames = new Set(clips.map((c) => c.name));
  for (const s of def.states) {
    if (ids.has(s.id)) out.push(`ANIM_STATE_DUPLICATE: ${s.id}`);
    ids.add(s.id);
    if (!clipNames.has(s.clip)) out.push(`ANIM_CLIP_MISSING: ${s.clip}`);
    if (s.speed && !(s.speed.ref > 0 && s.speed.min <= s.speed.max)) out.push(`ANIM_SPEED_INVALID: ${s.id}`);
  }
  if (!ids.has(def.initial)) out.push(`ANIM_STATE_UNKNOWN: ${def.initial}`);
  for (const t of def.transitions) {
    if (t.from !== '*' && !ids.has(t.from)) out.push(`ANIM_STATE_UNKNOWN: ${t.from}`);
    if (!ids.has(t.to)) out.push(`ANIM_STATE_UNKNOWN: ${t.to}`);
    if (!(t.duration >= 0)) out.push(`ANIM_DURATION_INVALID: ${t.from}->${t.to}`);
  }
  return out;
}
