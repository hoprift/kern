import * as THREE from 'three';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { button, numberInput, row, section } from '../ui.ts';
import type { DemoScene, SceneContext, SceneDefinition } from './types.ts';

const HALF = 10;
const PLAYER_SPEED = 6;
const state = { seed: 1, cubes: 12 };

/** Phase-1 demo: one WASD cube, seeded bouncing cubes, individual meshes. */
export const foundationScene: SceneDefinition = {
  id: 'foundation',
  label: 'Foundation',
  async create(ctx) {
    return new FoundationScene(ctx);
  },
};

class FoundationScene implements DemoScene {
  readonly engine: EngineBridge;
  private readonly ctx: SceneContext;
  private readonly meshes = new Map<number, THREE.Object3D>();
  private readonly geometry = new THREE.BoxGeometry(1, 1, 1);
  private playerId = 0;
  private extraIds: number[] = [];

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
    this.engine = new EngineBridge(ctx.runtime, HALF, ctx.tickRate);
    ctx.viewport.setGround(HALF);
    ctx.viewport.frame(HALF * 0.9);
    ctx.viewport.root.add(arenaBorder(HALF));
    ctx.settings.append(
      section(
        'Szene',
        row('Seed', numberInput(state.seed, (v) => ((state.seed = v | 0), this.reset()))),
        row('Würfel', numberInput(state.cubes, (v) => ((state.cubes = Math.max(0, v | 0)), this.reset()), { min: 0, max: 500 })),
        el2(button('+ Würfel', () => this.addCube()), button('− Würfel', () => this.removeCube())),
      ),
    );
    this.reset();
  }

  reset(): void {
    const { raw } = this.engine;
    raw.reset();
    for (const id of [...this.meshes.keys()]) this.removeMesh(id);
    this.extraIds = [];

    this.playerId = raw.spawn(0, 0.5, 0, 1);
    raw.set_player(this.playerId, PLAYER_SPEED);
    this.ctx.viewport.root.add(this.track(this.playerId, playerMesh(this.geometry)));

    const first = raw.spawn_swarm(state.cubes, state.seed, HALF);
    for (let i = 0; i < state.cubes; i++) this.addCubeMesh(first + i);
  }

  private addCube(): void {
    const id = this.engine.raw.spawn_swarm(1, state.seed + 1000 + this.extraIds.length, HALF);
    this.extraIds.push(id);
    this.addCubeMesh(id);
  }

  private removeCube(): void {
    // Remove the newest non-player entity.
    const ids = [...this.meshes.keys()].filter((id) => id !== this.playerId);
    const id = ids[ids.length - 1];
    if (id === undefined) return;
    this.engine.raw.despawn(id);
    this.removeMesh(id);
    this.extraIds = this.extraIds.filter((x) => x !== id);
  }

  private addCubeMesh(id: number): void {
    const hue = (id * 0.618034) % 1;
    const mesh = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.55, 0.58), roughness: 0.6 }));
    mesh.castShadow = mesh.receiveShadow = true;
    this.ctx.viewport.root.add(this.track(id, mesh));
  }

  private track(id: number, object: THREE.Object3D): THREE.Object3D {
    object.userData.entityId = id;
    object.visible = false; // until the first transform arrives
    this.meshes.set(id, object);
    return object;
  }

  private removeMesh(id: number): void {
    const object = this.meshes.get(id);
    if (!object) return;
    this.ctx.viewport.root.remove(object);
    object.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.Material | undefined;
      m?.dispose();
    });
    this.meshes.delete(id);
  }

  transfer(): Snapshot {
    return this.engine.syncTransforms();
  }

  apply(s: Snapshot): void {
    const d = s.data;
    for (let i = 0; i < s.count; i++) {
      const object = this.meshes.get(s.ids[i]);
      if (!object) continue;
      const o = i * s.stride;
      object.position.set(d[o], d[o + 1], d[o + 2]);
      object.quaternion.set(d[o + 3], d[o + 4], d[o + 5], d[o + 6]);
      object.scale.set(d[o + 7], d[o + 8], d[o + 9]);
      object.visible = true;
    }
  }

  cameraEntity() { return this.playerId; }

  cameraTarget() {
    return this.meshes.get(this.playerId);
  }

  pick(x: number, y: number): number {
    const hit = this.ctx.viewport.pick(x, y, [...this.meshes.values()]);
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && o.userData.entityId === undefined) o = o.parent;
    return o?.userData.entityId ?? 0;
  }

  dispose(): void {
    this.engine.dispose();
    this.geometry.dispose();
  }
}

function playerMesh(geometry: THREE.BufferGeometry): THREE.Object3D {
  const group = new THREE.Group();
  const body = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xff8a3d, roughness: 0.45 }));
  body.castShadow = true;
  // Nose on local +Z shows the facing direction computed in Rust.
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  nose.position.set(0, 0.1, 0.6);
  group.add(body, nose);
  return group;
}

export function arenaBorder(half: number): THREE.Object3D {
  const border = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(half * 2, 0.4, half * 2)),
    new THREE.LineBasicMaterial({ color: 0x6b7385 }),
  );
  border.position.y = 0.2;
  return border;
}

function el2(...children: HTMLElement[]): HTMLElement {
  const d = document.createElement('div');
  d.className = 'buttons';
  d.append(...children);
  return d;
}
