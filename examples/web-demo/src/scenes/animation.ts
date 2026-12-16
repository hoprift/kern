import * as THREE from 'three';
import { LOCOMOTION } from '../../../../packages/engine-runtime/src/animation/presets.ts';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { applyTwoBoneIK, GraphPlayer, loadAnimatedModel, type AnimatedModel } from '../anim-three.ts';
import { button, checkbox, el, fmt, row, section, selectInput, slider } from '../ui.ts';
import type { DemoScene, SceneContext, SceneDefinition } from './types.ts';

export const MANNEQUIN_URL = `${import.meta.env.BASE_URL}assets/mannequin.glb`;

/** Kept across rebuilds. */
const ui = { mode: 'graph' as 'graph' | 'clip', clip: 'Walk', speed: 1, fade: 0.25, skeleton: false, ik: false, simSpeed: 0, grounded: true, crouch: false };

/**
 * M13 animation playground: the engine mannequin (own GLB) with the
 * locomotion graph. "Graph" previews transitions from simulated params,
 * "Clip" plays one clip directly with playback controls.
 */
export const animationScene: SceneDefinition = {
  id: 'animation',
  label: 'Animation',
  preferredCamera: 'orbit',
  async create(ctx) {
    const model = await loadAnimatedModel(MANNEQUIN_URL, LOCOMOTION.rig);
    if (ctx.signal.aborted) return new AnimationScene(ctx, null);
    return new AnimationScene(ctx, model);
  },
};

class AnimationScene implements DemoScene {
  readonly engine: EngineBridge;
  private readonly ctx: SceneContext;
  private readonly model: AnimatedModel | null;
  private player: GraphPlayer | null = null;
  private clipAction: THREE.AnimationAction | null = null;
  private clipMixer: THREE.AnimationMixer | null = null;
  private paused = false;
  private helper: THREE.SkeletonHelper | null = null;
  private readonly target = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: 0xff5050 }));
  private readonly state = el('div', { className: 'char-status' });
  private readonly events = el('div', { className: 'event-log' });
  private time = 0;
  private jumpPulse = false;

  constructor(ctx: SceneContext, model: AnimatedModel | null) {
    this.ctx = ctx;
    this.model = model;
    this.engine = new EngineBridge(ctx.runtime, 0, ctx.tickRate);
    if (!model) return;
    ctx.viewport.setGround(6, { color: 0x262a33 });
    ctx.viewport.camera.position.set(2.2, 1.6, 3.2);
    ctx.viewport.controls.target.set(0, 0.9, 0);
    ctx.viewport.root.add(model.root, this.target);
    this.target.visible = false;

    const rig = model.rig;
    const graph = LOCOMOTION.graph;
    const rigText = rig.ok ? `${LOCOMOTION.rig.id}@${LOCOMOTION.rig.version} ✓ (${model.skinned.skeleton.bones.length} Knochen)` : `inkompatibel: ${rig.missing.join(', ') || rig.mismatch}`;
    const stateButtons = el('div', { className: 'buttons' }, ...graph.states.map((s) => button(s.id, () => this.player?.graph.play(s.id, ui.fade), `Übergang nach ${s.id} (${ui.fade}s)`)));
    ctx.settings.append(
      section(
        'Animation',
        row('Preset', el('span', { textContent: `${LOCOMOTION.id} v${LOCOMOTION.version}` })),
        row('Rig', el('span', { textContent: rigText })),
        row('Modus', selectInput([['graph', 'State Machine'], ['clip', 'Einzelner Clip']], ui.mode, (v) => {
          ui.mode = v as typeof ui.mode;
          ctx.rebuild();
        })),
        ...(ui.mode === 'clip'
          ? [
              row('Clip', selectInput(model.clipInfo.map((c) => [c.name, `${c.name} (${fmt(c.duration, 2)} s)`]), ui.clip, (v) => {
                ui.clip = v;
                ctx.rebuild();
              })),
              row('Tempo', slider(ui.speed, 0, 3, 0.05, (v) => (ui.speed = v))),
              el('div', { className: 'buttons' }, button('Play/Pause', () => (this.paused = !this.paused)), button('Anfang', () => this.clipAction && (this.clipAction.time = 0))),
            ]
          : [
              row('Geschw. m/s', slider(ui.simSpeed, 0, 8, 0.1, (v) => (ui.simSpeed = v))),
              row('Am Boden', checkbox(ui.grounded, (v) => (ui.grounded = v))),
              row('Ducken', checkbox(ui.crouch, (v) => (ui.crouch = v))),
              el('div', { className: 'buttons' }, button('Sprung', () => (this.jumpPulse = true))),
              row('Überblendung s', slider(ui.fade, 0, 1, 0.05, (v) => (ui.fade = v))),
              el('div', { className: 'hint', textContent: 'Übergangs-Vorschau (erzwingt den Zustand):' }),
              stateButtons,
            ]),
        row('Skelett', checkbox(ui.skeleton, (v) => {
          ui.skeleton = v;
          this.showSkeleton();
        })),
        row('Hand-IK', checkbox(ui.ik, (v) => (ui.ik = v))),
        this.state,
        this.events,
      ),
    );
    this.build();
  }

  private build(): void {
    const m = this.model!;
    this.player?.dispose();
    this.clipMixer?.stopAllAction();
    this.player = null;
    this.clipMixer = null;
    if (ui.mode === 'graph') {
      this.player = new GraphPlayer(m, LOCOMOTION.graph);
    } else {
      this.clipMixer = new THREE.AnimationMixer(m.root);
      this.clipAction = this.clipMixer.clipAction(m.clips.find((c) => c.name === ui.clip) ?? m.clips[0]);
      this.clipAction.play();
    }
    this.showSkeleton();
  }

  private showSkeleton(): void {
    this.helper?.removeFromParent();
    this.helper?.dispose();
    this.helper = null;
    if (ui.skeleton && this.model) {
      this.helper = new THREE.SkeletonHelper(this.model.root);
      this.ctx.viewport.root.add(this.helper);
    }
  }

  reset(): void {
    this.time = 0;
    if (this.model) this.build();
  }

  transfer(): Snapshot {
    return this.engine.syncTransforms();
  }

  apply(): void {}

  frame(dt: number): void {
    if (!this.model) return;
    this.time += dt;
    let label = '';
    if (this.player) {
      const params = { speed: ui.simSpeed, grounded: ui.grounded ? 1 : 0, crouching: ui.crouch ? 1 : 0, jumped: this.jumpPulse ? 1 : 0, airTime: ui.grounded ? 0 : 1, vy: ui.grounded ? 0 : -1 };
      this.jumpPulse = false;
      for (const e of this.player.graph.update(dt, params)) this.logEvent(`${e.state}: ${e.name}`);
      this.player.apply();
      label = this.player.graph.layers().map((l) => `${l.state} ${fmt(l.weight * 100, 0)}% ×${fmt(l.timeScale, 2)} t=${fmt(l.time, 2)}`).join(' → ');
      label = `Zustand: ${this.player.graph.current}\n${label}`;
    } else if (this.clipMixer && this.clipAction) {
      this.clipMixer.update(this.paused ? 0 : dt * ui.speed);
      label = `${ui.clip}: t=${fmt(this.clipAction.time, 2)} / ${fmt(this.clipAction.getClip().duration, 2)} s${this.paused ? ' (Pause)' : ''}`;
    }
    this.target.visible = ui.ik;
    if (ui.ik) {
      // Right hand follows a target circling in front of the figure.
      const t = this.time;
      this.target.position.set(-0.25 + 0.15 * Math.cos(t * 1.5), 1.25 + 0.2 * Math.sin(t * 1.5), 0.35);
      this.model.root.updateMatrixWorld(true);
      const m = this.model;
      const reached = applyTwoBoneIK(m.bone('upperArm_R'), m.bone('lowerArm_R'), m.bone('hand_R'), this.target.position, new THREE.Vector3(-0.6, 1.0, -0.5));
      label += `\nIK: ${reached ? 'erreicht' : 'außer Reichweite'}`;
    }
    this.state.textContent = label;
  }

  private logEvent(text: string): void {
    const line = el('div', { textContent: `${fmt(this.time, 2)} s  ${text}` });
    this.events.prepend(line);
    while (this.events.childElementCount > 6) this.events.lastElementChild?.remove();
  }

  pick(): number {
    return 0;
  }

  dispose(): void {
    this.player?.dispose();
    this.clipMixer?.stopAllAction();
    this.helper?.dispose();
    this.engine.dispose();
  }
}
