import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { decodeMeta, encodeMeta, type ReplayMeta } from '../../../packages/engine-runtime/src/replay.ts';
import { installRound } from '../../../packages/engine-runtime/src/round.ts';
import { setCourseProfile } from './scenes/character.ts';
import { setTunedParams } from './scenes/racing.ts';
import type { DemoScene } from './scenes/types.ts';
import { button, byId, el } from './ui.ts';
import { comparisonButton } from './replay-comparison.ts';
import type { Highlight } from '../../../packages/engine-runtime/src/replay-highlights.ts';

interface Deps {
  director: ReturnType<typeof import('./director.ts').replayDirector>;
  runtime: EngineRuntime;
  scene(): DemoScene | null;
  sceneId(): string;
  /** Rebuilds a scene from scratch, optionally with a fixed tick rate. */
  reload(id: string, tickRate?: number, seeking?: boolean, playback?: ReplayMeta): Promise<void>;
  setRunning(running: boolean): void;
  lockSetup(locked:boolean):void;
}

const STORAGE_KEY = 'engine-playground-replay';

/** Top-bar replay controls: record, stop, play, save, load. */
export function buildReplayControls(target: HTMLElement, deps: Deps) {
  const timeline = byId('timeline');
  const range = byId<HTMLInputElement>('tick-range');
  const number = byId<HTMLInputElement>('tick-number');
  const label = byId('tick-label');
  let seeking = false;
  let dragging = false;
  let lastReplay: Uint8Array | null = loadStored();
  const status = el('span', { className: 'status mono' });
  const fileInput = el('input', { type: 'file', accept: '.rply,application/octet-stream', hidden: true });

  const say = (text: string) => { status.textContent = text; };

  const record = button('● Rec', async () => {
    if (!deps.scene()?.replayMeta) return say('Szene ohne Replay-Unterstützung');
    const id=deps.sceneId();
    await deps.reload(id);
    const scene=deps.scene();
    if(!scene?.replayMeta || deps.sceneId()!==id) return say('Aufnahme abgebrochen');
    deps.lockSetup(true);
    scene.engine.raw.start_recording(encodeMeta(scene.replayMeta!()), 30);
    deps.setRunning(true);
  }, 'Aufnahme ab frischem Szenenstart');
  record.classList.add('rec');

  const stop = button('■', () => {
    const raw = deps.scene()?.engine.raw;
    if (!raw) return;
    deps.lockSetup(false);
    wasActive=false;
    if (raw.is_recording) {
      if(!raw.tick){raw.stop_recording();deps.setRunning(false);return say('Leere Aufnahme');}
      lastReplay = raw.stop_recording();
      store(lastReplay);
      deps.setRunning(false);
      say(`aufgenommen: ${summary(lastReplay).ticks} Ticks`);
    } else {
      deps.director.close();
      raw.stop_playback();
      say('Gestoppt');
      deps.setRunning(false);
    }
  }, 'Aufnahme/Wiedergabe stoppen');

  const play = (bytes: Uint8Array, paused = false) => async () => {
    try {
      const meta = decodeMeta(deps.runtime, bytes);
      if(meta.players) return say('Mehrspieler-Replay bitte in '+(meta.scene==='racing'?'Sprint':'Parcours')+' laden')
      if (meta.scene === 'drive') return say(`Szene „${meta.scene}“ hier nicht abspielbar`);
      if (meta.scene === 'character') setCourseProfile(meta.character);
      if (meta.scene === 'racing' || meta.scene === 'forma') setTunedParams(meta.vehicleParams);
      await deps.reload(meta.scene, meta.tickRate, paused, meta);
      const scene=deps.scene();
      if(!scene || deps.sceneId()!==meta.scene) return say('Wiedergabe abgebrochen');
      if(meta.rules){
        if(meta.scene==='explore') throw Error('Runden benötigen eine einzelne Figur oder ein Fahrzeug');
        installRound(scene.engine.raw,scene.engine.syncTransforms().ids[0],meta.rules);
      }
      const error = scene.engine.raw.start_playback(bytes);
      if (error) return say(`Fehler: ${error}`);
      if (meta.scene==='racing') {
        if (paused) deps.director.resume(scene.cameraTarget?.());
        else deps.director.start(bytes,scene.cameraTarget?.());
      }
      deps.lockSetup(true);
      wasActive = true;
      deps.setRunning(!paused);
      return scene;
    } catch (e) {
      say(`Fehler: ${(e as Error).message}`);
    }
  };

  const playButton = button('▶ Replay', () => (lastReplay ? void play(lastReplay)() : say('kein Replay vorhanden')), 'Letztes Replay abspielen');
  const save = button('⤓', () => {
    if (!lastReplay) return say('kein Replay vorhanden');
    const url = URL.createObjectURL(new Blob([lastReplay as BlobPart], { type: 'application/octet-stream' }));
    const a = el('a', { href: url, download: `replay-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.rply` });
    a.click();
    URL.revokeObjectURL(url);
  }, 'Replay als Datei speichern');
  const load = button('⤒', () => fileInput.click(), 'Replay-Datei laden und abspielen');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const s = summary(bytes);
    if (!s.ok) return say(`ungültig: ${s.error}`);
    lastReplay = bytes;
    store(bytes);
    await play(bytes)();
  });

  target.append(record, stop, playButton, save, load, fileInput,
    comparisonButton(deps.runtime,()=>lastReplay,()=>deps.scene()?.source), status);

  let wasActive = false;
  function display(cursor: number, length: number) {
    timeline.hidden = false;
    range.max = number.max = String(length);
    label.textContent = 'Tick ' + cursor + ' / ' + length;
    if (!dragging) range.value = String(cursor);
    if (document.activeElement !== number) number.value = String(cursor);
  }

  const highlights = deps.director.highlights;
  const playClip = (clip:Highlight) => void seek(clip.start,clip);
  deps.director.onClip(clip=>{
    if (clip && !seeking) playClip(clip);
    else { highlights.select(); deps.setRunning(false); }
  });

  async function seek(tick: number, clip?:Highlight) {
    let scene = deps.scene();
    if (!scene || !lastReplay || seeking || !Number.isSafeInteger(tick)) return;
    const [loaded, , current, length] = scene.engine.raw.playback_status();
    if (!loaded) return;
    tick = Math.max(0, Math.min(tick, length));
    seeking = true;
    highlights.select(clip);
    deps.setRunning(false);
    try {
      let cursor = current;
      if (tick < current) {
        const fresh = await play(lastReplay, true)();
        if (!fresh) return;
        scene = fresh;
        cursor = 0;
      }
      do {
        if (scene !== deps.scene()) return;
        const next = scene.engine.raw.advance_playback(tick);
        if (next <= cursor && cursor < tick) return;
        cursor = next;
        if (cursor < tick) await new Promise(requestAnimationFrame);
      } while (cursor < tick);
      scene.clearTrails?.();
      display(cursor, length);
      number.value = String(cursor);
      if (clip && highlights.active===clip) deps.setRunning(true);
    } finally {
      seeking = false;
    }
  }
  range.oninput = () => {
    dragging = true;
    label.textContent = 'Ziel ' + range.value;
  };
  range.onchange = () => { dragging = false; void seek(range.valueAsNumber); };
  range.onblur = () => { dragging = false; };
  byId('tick-go').onclick = () => void seek(number.valueAsNumber);
  number.onkeydown = e => { if (e.key === 'Enter') void seek(number.valueAsNumber); };
  byId('tick-back').onclick = () => void seek((deps.scene()?.engine.raw.tick ?? 0) - 1);
  byId('tick-next').onclick = () => void seek((deps.scene()?.engine.raw.tick ?? 0) + 1);

  setInterval(() => {
    const raw = deps.scene()?.engine.raw;
    if (seeking) return;
    timeline.hidden = !raw || raw.is_recording;
    if (!raw) return;
    if (raw.is_recording) return say(`● REC ${(raw.sim_time).toFixed(1)} s`);
    const [loaded, active, cursor, length, checked, diverged, divTick] = raw.playback_status();
    if (!loaded) {timeline.hidden=true; wasActive=false; return;}
    if (!dragging) display(cursor, length);
    else timeline.hidden = false;
    // Freeze the end state so it can be inspected (live input would change it).
    if (wasActive && !active) deps.setRunning(false);
    wasActive = active === 1;
    if (diverged) {
      const field=raw.playback_divergence().split(' ')[3];
      say('⚠ Abweichung bei Tick '+divTick+(field?' · '+field:''));
    }
    else if (active) say(`▶ ${cursor}/${length}`);
    else say(`✓ identisch (${checked} Checkpoints)`);
  }, 250);

  function summary(bytes: Uint8Array): { ok: boolean; ticks?: number; error?: string } {
    return JSON.parse(deps.runtime.wasm.replay_summary(bytes));
  }
  return {
    update(raw:DemoScene['engine']['raw'],seconds:number) {
      const clip = highlights.active;
      const dt = seconds*highlights.speed;
      if (!clip) return raw.update(dt);
      const current = raw.tick;
      const remaining = (clip.end-current-raw.alpha)/raw.tick_rate;
      // The exported f32 interpolation fraction can round up to one.
      // Finish with an exact seek instead of feeding a zero delta forever.
      const steps = dt>=remaining ? raw.advance_playback(clip.end)-current : raw.update(dt);
      if (raw.tick>=clip.end) {
        deps.setRunning(false);
        const next=highlights.next();
        if (next) {
          // Rebuilding the scene must wait until the current frame has rendered.
          queueMicrotask(()=>{ if (highlights.active===clip) playClip(next); });
        } else highlights.select();
      }
      return steps;
    },
    busy: () => seeking,
    jump(tick: number) {
      if (seeking || !deps.scene()?.engine.raw.playback_status()[0]) return false;
      void seek(tick);
      return true;
    },
  };
}

function store(bytes: Uint8Array): void {
  try {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    localStorage.setItem(STORAGE_KEY, btoa(bin));
  } catch {
    // storage full or unavailable – the replay stays in memory
  }
}

function loadStored(): Uint8Array | null {
  try {
    const b64 = localStorage.getItem(STORAGE_KEY);
    return b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : null;
  } catch {
    return null;
  }
}
