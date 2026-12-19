import * as THREE from 'three';
import { batchStatics } from '@kern/renderer-three';
import {
  addCourse,
  buildCourse,
  CHARACTER_ACTION,
  COURSE_STARTS,
  type CourseStart,
  cameraRelativeInput,
  characterArray,
  type CharacterConfig,
  type Course,
  DEFAULT_CHARACTER,
  readCharacter,
  type CharacterState,
} from '../../../../packages/engine-runtime/src/character.ts';
import { characterParams, LOCOMOTION } from '../../../../packages/engine-runtime/src/animation/presets.ts';
import { GraphPlayer, loadAnimatedModel, type AnimatedModel } from '../anim-three.ts';
import { MANNEQUIN_URL } from './animation.ts';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { staticCollidersDebug } from '../debug-draw.ts';
import { footPlacement } from '../foot-placement.ts';
import type { InputSample } from '../input.ts';
import { button, el, fmt, row, section, slider, selectInput } from '../ui.ts';
import type { DemoScene, SceneContext, SceneDefinition } from './types.ts';

/** Survives scene rebuilds so slider changes are kept. */
const config: CharacterConfig = { ...DEFAULT_CHARACTER };
let start: CourseStart = 'standard';

export function setCourseProfile(profile?: CharacterConfig) {
  Object.assign(config, DEFAULT_CHARACTER, profile);
}

/**
 * M11 character playground: the Rust controller on a course with stairs
 * (0.15/0.25/0.5 m), ramps (20/35/50°), walls, a crouch tunnel, pillars,
 * a jump gap and terrain. WASD relative to the camera, Space jump, Shift
 * run, C crouch. The figure is the engine mannequin driven by the
 * locomotion animation graph (M13); a primitive figure is the fallback.
 */
export const characterScene: SceneDefinition = {
  id: 'character',
  label: 'Character-Controller',
  preferredCamera: 'third-person',
  async create(ctx) {
    // The animated mannequin is optional: without it the primitive figure is used.
    const model = await loadMannequin(ctx);
    if (ctx.playback) start = ctx.playback.courseStart ?? 'standard';
    return new CharacterScene(ctx, model);
  },
};

export async function loadMannequin(ctx:SceneContext) {
  const model=await loadAnimatedModel(MANNEQUIN_URL,LOCOMOTION.rig).catch(()=>null);
  ctx.signal.throwIfAborted();
  return model?.rig.ok ? model : null;
}

class CharacterScene implements DemoScene {
  readonly engine: EngineBridge;
  private readonly ctx: SceneContext;
  private readonly course: Course = buildCourse(start);
  private platform?: THREE.Object3D;
  private platformOutline?: THREE.LineSegments;
  private lastTick = 0;
  private id = 0;
  private respawn = false;
  private respawnAt = 0;

  replayMeta() {
    return {format:'engine-replay',version:1,scene:'character',
      tickRate:this.engine.raw.tick_rate, character:{...config}, courseStart:start} as const;
  }
  private figure: Avatar;
  private readonly model: AnimatedModel | null;
  private readonly status = el('div', { className: 'char-status' });
  private readonly lastFeet = new THREE.Vector3();
  private readonly target: { position: THREE.Vector3; quaternion: THREE.Quaternion; height?: number } = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
  private height = 1.8;

  constructor(ctx: SceneContext, model: AnimatedModel | null) {
    this.model = model;
    this.figure = new Figure();
    this.ctx = ctx;
    this.engine = new EngineBridge(ctx.runtime, 0, ctx.tickRate);
    const sliders: [keyof CharacterConfig, string, number, number, number][] = [
      ['walk_speed', 'Gehen m/s', 1, 10, 0.5],
      ['run_speed', 'Rennen m/s', 2, 15, 0.5],
      ['ground_accel', 'Antritt m/s²', 5, 90, 1],
      ['ground_decel', 'Bremsen m/s²', 5, 90, 1],
      ['turn_rate', 'Drehtempo 1/s', 2, 30, 1],
      ['jump_speed', 'Sprung m/s', 2, 12, 0.5],
      ['gravity', 'Schwerkraft', 5, 40, 1],
      ['air_accel', 'Luftkontrolle', 0, 40, 1],
      ['step_height', 'Stufenhöhe', 0, 0.6, 0.05],
      ['max_slope_deg', 'Max. Hang °', 10, 80, 1],
    ];
    const respawn = button('Respawn', () => {
      const raw=this.engine.raw;
      if(raw.playback_status()[0]) return;
      if(!raw.is_recording){raw.respawn_character(this.id);return;}
      this.respawnAt=raw.tick;this.respawn=true;
    });
    respawn.dataset.recordable='';
    const station = selectInput(Object.entries(COURSE_STARTS), start, choice => {
      start = choice as CourseStart;
      ctx.rebuild();
    });
    station.id = 'course-start';
    this.status.id = 'character-debug';
    ctx.settings.append(
      section('Bewegungsanalyse', row('Start', station), this.status,
        el('div', { className:'hint' }, 'Sprung halten für mehr Höhe. „Collider“ zeigt die Bodenpunkte links in Grün und rechts in Orange.')),
      section(
        'Character',
        ...sliders.map(([k, label, min, max, step]) =>
          row(label, slider(config[k], min, max, step, (v) => {
            if (this.engine.raw.is_recording || this.engine.raw.playback_status()[0]) return;
            config[k] = v;
            this.engine.raw.set_character_config(this.id, characterArray(config));
          })),
        ),
        el('div', { className: 'buttons' },
          respawn,
          button('Standard', () => {
            Object.assign(config, DEFAULT_CHARACTER);
            ctx.rebuild();
          }),
        ),
        el('div', { className: 'hint' }, 'Kamerarelativ gehen · Maus ziehen zum Umsehen · Tasten im Menü ändern'),
      ),
    );
    this.build();
  }

  private build(): void {
    const raw = this.engine.raw;
    const rejected = addCourse(raw, this.course);
    if (rejected) console.warn(`course: ${rejected} rejected (${raw.last_error})`);
    const [x, y, z] = this.course.spawn;
    this.id = raw.spawn_character(x, y, z, Math.PI, characterArray(config));
    this.lastTick = 0;
    this.figure = this.model ? new MannequinAvatar(this.model, this.ctx, this.engine) : new Figure();
    const meshes = courseMeshes(this.course);
    this.ctx.viewport.surfaces.bind(meshes);
    const index = this.course.shuttleIndex;
    if (index !== undefined) {
      const mesh = meshes.children[index] as THREE.Mesh;
      this.platform = mesh;
      this.platformOutline = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color:0x5ad19a }));
      this.ctx.viewport.debug.add(this.platformOutline);
    }
    this.ctx.viewport.root.add(batchStatics(meshes, this.platform), this.figure.root);
    this.ctx.viewport.debug.add(staticCollidersDebug(this.engine, this.ctx.runtime.memory, index));
    const cam = this.ctx.viewport.camera;
    cam.position.set(x, y + 4, z + 8);
    this.ctx.viewport.controls.target.set(x, y + 1, z);
    this.lastFeet.set(x, y, z);
  }

  reset(): void {
    this.figure.dispose?.();
    this.respawn = false;
    this.engine.raw.reset();
    this.ctx.viewport.clearScene();
    this.build();
  }

  input(s: InputSample): InputSample {
    const cam = this.ctx.viewport.camera;
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const [x, y] = cameraRelativeInput(s.x, s.y, Math.atan2(dir.x, dir.z));
    const k = s.keys;
    const actions = CHARACTER_ACTION.directional | CHARACTER_ACTION.variableJump |
      (k?.space ? CHARACTER_ACTION.jump : 0) | (k?.shift ? CHARACTER_ACTION.run : 0) | (k?.crouch ? CHARACTER_ACTION.crouch : 0);
    return { x, y, actions: actions | (this.respawn ? 64 : 0) };
  }

  transfer(): Snapshot {
    return this.engine.syncTransforms();
  }

  apply(s: Snapshot): void {
    for (let i = 0; i < s.count; i++) {
      if (s.ids[i] !== this.id) continue;
      const o = i * s.stride;
      this.figure.root.position.set(s.data[o], s.data[o + 1], s.data[o + 2]);
      this.figure.root.quaternion.set(s.data[o + 3], s.data[o + 4], s.data[o + 5], s.data[o + 6]);
    }
  }

  frame(): void {
    if (this.respawn && this.engine.raw.tick > this.respawnAt) this.respawn=false;
    const st = readCharacter(this.engine.raw, this.id);
    if (!st) return;
    const raw = this.engine.raw;
    if (this.platform && this.platformOutline) {
      this.platform.position.z = raw.shuttle_z() ?? this.platform.position.z;
      this.platformOutline.position.copy(this.platform.position);
    }
    const elapsed = Math.max(0, raw.tick - this.lastTick) / raw.tick_rate;
    this.lastTick = raw.tick;
    this.figure.update(st, elapsed);
    this.ctx.atmosphere.walker(this.figure.root.position,st.speed,st.grounded);
    // In scene-orbit mode the orbit follows the figure (feet delta).
    const p = this.figure.root.position;
    if (this.ctx.viewport.cameraMode === 'orbit') {
      const d = this.target.position.copy(p).sub(this.lastFeet);
      this.ctx.viewport.camera.position.add(d);
      this.ctx.viewport.controls.target.add(d);
    }
    this.lastFeet.copy(p);
    this.height = st.height;
    this.status.textContent =
      `${st.grounded ? 'Boden' : 'Luft'}${st.crouching ? ' · geduckt' : ''} · ${fmt(st.speed, 1)} m/s · ` +
      `Hang ${fmt((Math.acos(Math.min(1, st.groundNormal[1])) * 180) / Math.PI, 0)}° · y ${fmt(p.y, 2)} m\n` +
      `Vertikal ${fmt(st.velocity[1], 2)} m/s · ${this.figure.description ?? 'Ersatzfigur'}` +
      (st.stepped ? ' · Stufe' : st.landed ? ' · Landung' : '');
  }

  hudMode(){return this.height<1.5?'Geduckt':'Zu Fuß';}

  cameraEntity() { return this.id; }

  cameraTarget() {
    this.target.position.copy(this.figure.root.position);
    this.target.quaternion.copy(this.figure.root.quaternion);
    this.target.height = this.height * 0.9;
    return this.target;
  }

  pick(x: number, y: number): number {
    return this.ctx.viewport.pick(x, y, [this.figure.root]) ? this.id : 0;
  }

  dispose(): void {
    this.figure.dispose?.();
    this.engine.dispose();
  }
}

export interface Avatar {
  readonly description?: string;
  dispose?(): void;
  readonly root: THREE.Object3D;
  update(st: CharacterState, dt: number, rolling?:boolean): void;
}

/** The engine mannequin with the locomotion graph (sim state → animation). */
export class MannequinAvatar implements Avatar {
  readonly root: THREE.Object3D;
  private readonly player: GraphPlayer;

  private readonly feet: ReturnType<typeof footPlacement>;
  private supported = 0;
  private grounded = false;
  get description() {
    const labels: Record<string,string> = { idle:'Stand', walk:'Gehen', run:'Laufen', crouch:'Hocke', jump:'Absprung', fall:'Fall', land:'Landung' };
    return (labels[this.player.graph.current] ?? 'Stand') + ' · Fußstützen ' + this.supported + '/2';
  }

  constructor(model: AnimatedModel, ctx: SceneContext, engine: EngineBridge) {
    this.root = model.root;
    this.player = new GraphPlayer(model, LOCOMOTION.graph);
    this.feet = footPlacement(model, ctx, engine.raw);
  }

  update(st: CharacterState, dt: number, rolling=false): void {
    this.feet.restore();
    if (dt > 0) {
      const params = characterParams(st);
      if (this.grounded && !st.grounded && st.velocity[1] > 0) params.jumped = 1;
      this.player.graph.update(dt, params);
    }
    this.grounded = st.grounded;
    this.player.apply(st.speed);
    this.supported = this.feet.apply(st.grounded&&!rolling);
  }

  dispose() {
    this.feet.restore();
    this.player.dispose();
  }
}

/** Test figure from primitives; feet at the origin, facing +Z. */
export class Figure implements Avatar {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly legs: THREE.Mesh[] = [];
  private phase = 0;

  constructor() {
    const skin = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, roughness: 0.6 });
    const shirt = new THREE.MeshStandardMaterial({ color: 0x3f7fd8, roughness: 0.6 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.8 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.5, 4, 12), shirt);
    torso.position.y = 1.15;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), skin);
    head.position.y = 1.62;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), skin);
    nose.position.set(0, 1.62, 0.2);
    for (const x of [-0.12, 0.12]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.55, 4, 8), pants);
      leg.geometry.translate(0, -0.37, 0);
      leg.position.set(x, 0.8, 0);
      this.legs.push(leg);
    }
    for (const m of [torso, head, nose, ...this.legs]) m.castShadow = true;
    this.body.add(torso, head, nose, ...this.legs);
    this.root.add(this.body);
  }

  /** Crouch squash and a leg swing (real animation comes in M13). */
  update(st: Pick<CharacterState, 'height' | 'speed' | 'grounded'>, dt: number): void {
    const { height, speed, grounded } = st;
    this.body.scale.y = height / 1.8;
    this.phase += dt * speed * 2.2;
    const swing = grounded ? Math.sin(this.phase) * Math.min(1, speed / 4) * 0.6 : 0.35;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = grounded ? -swing : -0.2;
  }
}

export function courseMeshes(course: Course): THREE.Group {
  const group = new THREE.Group();
  const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const colors: Record<string, THREE.Material> = {};
  const pick = (label: string) => {
    const key = label.split(' ')[0];
    const color = { Boden: 0x3a3f4a, Treppe: 0x8a7f6a, Rampe: 0x6a8a6f, Wand: 0x6b7385, Tunnel: 0x8a6a6a, Tunneldecke: 0x8a6a6a, Säule: 0x9a9aa8, Plattform: 0x7a6aa0, Kiste: 0xc09040 }[key] ?? 0x777777;
    const material = colors[key] ??= mat(color);
    material.userData.kernFinish = { Boden: 'earth', Treppe: 'wood', Rampe: 'grass',
      Säule: 'metal', Plattform: 'metal', Kiste: 'wood' }[key];
    return material;
  };
  for (const it of course.items) {
    let geo: THREE.BufferGeometry;
    if (it.kind === 'cylinder') geo = new THREE.CylinderGeometry(it.h[0], it.h[0], it.h[1] * 2, 20);
    else geo = new THREE.BoxGeometry(it.h[0] * 2, it.h[1] * 2, it.h[2] * 2);
    const mesh = new THREE.Mesh(geo, pick(it.label));
    mesh.position.set(...it.c);
    if (it.q) mesh.quaternion.set(...it.q);
    else mesh.rotation.y = it.yaw ?? 0;
    mesh.castShadow = it.label !== 'Boden';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.add(terrainMesh(course.terrain));
  return group;
}

/** Terrain mesh with the engine's triangle split (00,10,11 / 00,11,01). */
function terrainMesh(t: Course['terrain']): THREE.Mesh {
  const pos = new Float32Array(t.nx * t.nz * 3);
  for (let j = 0; j < t.nz; j++) {
    for (let i = 0; i < t.nx; i++) {
      const k = j * t.nx + i;
      pos.set([t.origin[0] + i * t.cell, t.heights[k], t.origin[1] + j * t.cell], k * 3);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < t.nz - 1; j++) {
    for (let i = 0; i < t.nx - 1; i++) {
      const a = j * t.nx + i;
      const b = a + 1;
      const c = a + t.nx + 1;
      const d = a + t.nx;
      idx.push(a, c, b, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x5f7a4a, roughness: 0.95, flatShading: true }));
  mesh.material.userData.kernFinish = 'grass';
  mesh.receiveShadow = true;
  return mesh;
}
