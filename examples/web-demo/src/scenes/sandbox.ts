import * as THREE from 'three';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { buildSandbox, readEvents, SANDBOX_SCENARIOS, type Sandbox, type SandboxScenario } from '../../../../packages/engine-runtime/src/physics.ts';
import { STATIC_KIND, STATIC_STRIDE } from '../../../../packages/engine-runtime/src/collision.ts';
import { staticCollidersDebug } from '../debug-draw.ts';
import { button, el, row, section, selectInput } from '../ui.ts';
import { CarModel } from './racing.ts';
import type { DemoScene, SceneContext, SceneDefinition } from './types.ts';

const state: { scenario: SandboxScenario } = { scenario: 'pit-100' };

export function setSandboxScenario(s: SandboxScenario): void {
  state.scenario = s;
}

/**
 * M10 physics sandbox: dynamic spheres/boxes and car bodies from
 * `buildSandbox` (same worlds as the Node tests and `benchmark_run`).
 * Spheres and boxes are two InstancedMeshes fed from the matrix export.
 */
export const sandboxScene: SceneDefinition = {
  id: 'sandbox',
  label: 'Physik-Sandbox',
  preferredCamera: 'orbit',
  async create(ctx) {
    return new SandboxScene(ctx);
  },
};

interface Slot {
  mesh: THREE.InstancedMesh | null;
  index: number;
  car: CarModel | null;
  yaw: number;
}

class SandboxScene implements DemoScene {
  readonly engine: EngineBridge;
  private readonly ctx: SceneContext;
  private sandbox!: Sandbox;
  private readonly slots = new Map<number, Slot>();
  private spheres: THREE.InstancedMesh | null = null;
  private boxes: THREE.InstancedMesh | null = null;
  private readonly cars: CarModel[] = [];
  private walls: THREE.Group | null = null;
  private readonly info = el('span');
  private readonly log = el('div', { className: 'event-log' });
  private eventCount = 0;
  private peakImpulse = 0;
  private readonly tmp = new THREE.Matrix4();
  private readonly yawQ = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
    this.engine = new EngineBridge(ctx.runtime, 0, ctx.tickRate);
    ctx.settings.append(
      section(
        'Physik-Sandbox',
        row(
          'Szenario',
          selectInput(Object.entries(SANDBOX_SCENARIOS), state.scenario, (v) => {
            state.scenario = v as SandboxScenario;
            ctx.rebuild();
          }),
        ),
        row('Status', this.info),
        el('div', { className: 'buttons' }, button('Kugelregen (+50)', () => this.rain())),
        this.log,
      ),
    );
    this.build();
  }

  private build(): void {
    const raw = this.engine.raw;
    this.sandbox = buildSandbox(raw, state.scenario);
    const half = this.sandbox.halfExtent;
    this.ctx.viewport.setGround(half, { color: 0x2a2e36 });
    this.ctx.viewport.frame(state.scenario.startsWith('pit-') ? Math.min(half, 40) : 18);
    this.ctx.viewport.debug.add(staticCollidersDebug(this.engine, this.ctx.runtime.memory));
    this.walls?.removeFromParent();
    this.walls = this.wallMeshes();
    this.ctx.viewport.root.add(this.walls);
    this.rebuildMeshes();
  }

  /** Visible walls from the engine's static export (the floor is the ground plane). */
  private wallMeshes(): THREE.Group {
    const raw = this.engine.raw;
    const n = raw.sync_statics();
    const d = new Float32Array(this.ctx.runtime.memory.buffer, raw.statics_ptr(), n * STATIC_STRIDE);
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: 0x6b7385, roughness: 0.8, transparent: true, opacity: 0.85 });
    for (let i = 0; i < n; i++) {
      const o = i * STATIC_STRIDE;
      if (d[o + 1] !== STATIC_KIND.box || d[o + 3] < 0) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(d[o + 5] * 2, d[o + 6] * 2, d[o + 7] * 2), material);
      mesh.position.set(d[o + 2], d[o + 3], d[o + 4]);
      mesh.quaternion.set(d[o + 8], d[o + 9], d[o + 10], d[o + 11]);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  private rebuildMeshes(): void {
    for (const m of [this.spheres, this.boxes]) {
      if (!m) continue;
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    const nS = this.sandbox.entities.filter((e) => e.shape === 'sphere').length;
    const nB = this.sandbox.entities.filter((e) => e.shape === 'box').length;
    const make = (geo: THREE.BufferGeometry, n: number, color: number) => {
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), Math.max(1, n));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = n <= 1000;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = n;
      this.ctx.viewport.root.add(mesh);
      return mesh;
    };
    // Instance matrices carry the entity scale = diameter / edge length.
    this.spheres = make(new THREE.SphereGeometry(0.5, 16, 10), nS, 0x5aa9ff);
    this.boxes = make(new THREE.BoxGeometry(1, 1, 1), nB, 0xd9a441);
    let iS = 0;
    let iB = 0;
    for (const e of this.sandbox.entities) {
      if (this.slots.has(e.id)) continue;
      if (e.shape === 'car') {
        const car = new CarModel();
        this.ctx.viewport.root.add(car.root);
        this.cars.push(car);
        this.slots.set(e.id, { mesh: null, index: 0, car, yaw: e.id === this.sandbox.car ? Number.NaN : (e.yaw ?? 0) });
      } else {
        this.slots.set(e.id, { mesh: null, index: 0, car: null, yaw: 0 });
      }
    }
    for (const e of this.sandbox.entities) {
      const slot = this.slots.get(e.id)!;
      if (e.shape === 'sphere') Object.assign(slot, { mesh: this.spheres, index: iS++ });
      if (e.shape === 'box') Object.assign(slot, { mesh: this.boxes, index: iB++ });
    }
  }

  private rain(): void {
    const raw = this.engine.raw;
    const h = this.sandbox.halfExtent - 3;
    let seed = this.sandbox.entities.length * 7919;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    for (let i = 0; i < 50; i++) {
      const id = raw.spawn((rnd() * 2 - 1) * h, 8 + rnd() * 6, (rnd() * 2 - 1) * h, 1);
      raw.set_collider_sphere(id, 0.5, 0, false);
      raw.set_body(id, 0, 1, 0.6, 0.3, 1, 0);
      this.sandbox.entities.push({ id, shape: 'sphere', size: 1 });
    }
    this.rebuildMeshes();
  }

  reset(): void {
    this.engine.raw.reset();
    for (const c of this.cars) c.root.removeFromParent();
    this.cars.length = 0;
    this.slots.clear();
    this.ctx.viewport.debug.clear();
    this.eventCount = 0;
    this.peakImpulse = 0;
    this.build();
  }

  transfer(): Snapshot {
    return this.engine.syncMatrices();
  }

  apply(s: Snapshot): void {
    const d = s.data;
    for (let i = 0; i < s.count; i++) {
      const slot = this.slots.get(s.ids[i]);
      if (!slot) continue;
      const o = i * s.stride;
      if (slot.mesh) {
        (slot.mesh.instanceMatrix.array as Float32Array).set(d.subarray(o, o + 16), slot.index * 16);
      } else if (slot.car) {
        this.tmp.fromArray(d, o);
        const root = slot.car.root;
        root.position.setFromMatrixPosition(this.tmp);
        root.quaternion.setFromRotationMatrix(this.tmp);
        // Unpowered cars have no vehicle heading: use the spawn yaw.
        if (!Number.isNaN(slot.yaw)) root.quaternion.copy(this.yawQ.setFromAxisAngle(this.up, slot.yaw));
      }
    }
    if (this.spheres) this.spheres.instanceMatrix.needsUpdate = true;
    if (this.boxes) this.boxes.instanceMatrix.needsUpdate = true;
  }

  frame(): void {
    // Events of the last tick (the app runs 0..n ticks per frame; enough for a log).
    const events = readEvents(this.engine.raw, this.ctx.runtime.memory);
    for (const ev of events) {
      this.eventCount++;
      this.peakImpulse = Math.max(this.peakImpulse, ev.impulse);
      if (ev.kind === 'begin' && ev.impulse > 2000) this.ctx.viewport.rig.shake(Math.min(1, ev.impulse / 8000));
      if (ev.kind === 'begin' && ev.impulse > 50) {
        const line = el('div');
        line.textContent = `Tick ${this.engine.raw.tick}: ${ev.a} ↔ ${ev.b} · ${ev.impulse.toFixed(0)} N·s`;
        this.log.prepend(line);
        while (this.log.childElementCount > 6) this.log.lastElementChild?.remove();
      }
    }
    this.info.textContent = `${this.sandbox.entities.length} Körper · ${this.engine.raw.contacts} Kontakte · ${this.engine.raw.pair_candidates} Paare · ${this.eventCount} Events`;
  }

  cameraTarget() {
    return this.slots.get(this.sandbox.car)?.car?.root;
  }

  pick(x: number, y: number): number {
    const hit = this.ctx.viewport.pick(x, y, [this.spheres, this.boxes].filter((m): m is THREE.InstancedMesh => !!m));
    if (hit?.instanceId === undefined) return 0;
    for (const [id, slot] of this.slots) if (slot.mesh === hit.object && slot.index === hit.instanceId) return id;
    return 0;
  }

  dispose(): void {
    this.engine.dispose();
  }
}
