import * as THREE from 'three';
import type { EngineBridge } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { STATIC_KIND, STATIC_STRIDE } from '../../../packages/engine-runtime/src/collision.ts';

/**
 * Wireframes of all static colliders as one LineSegments (one draw call),
 * built from the engine's own export – shows exactly what Rust collides
 * with, not what the scene thinks it added.
 */
export function staticCollidersDebug(engine: EngineBridge, memory: WebAssembly.Memory, skipIndex?: number): THREE.LineSegments {
  const raw = engine.raw;
  const count = raw.sync_statics();
  const data = new Float32Array(memory.buffer, raw.statics_ptr(), count * STATIC_STRIDE);
  const pos: number[] = [];
  const v = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const seg = 24;
  const circle = (k: number) => [Math.cos((k / seg) * Math.PI * 2), Math.sin((k / seg) * Math.PI * 2)];
  for (let i = 0; i < count; i++) {
    if (i === skipIndex) continue;
    const o = i * STATIC_STRIDE;
    const kind = data[o + 1];
    const [cx, cy, cz, a, b, c] = [data[o + 2], data[o + 3], data[o + 4], data[o + 5], data[o + 6], data[o + 7]];
    q.set(data[o + 8], data[o + 9], data[o + 10], data[o + 11]);
    const world = (x: number, y: number, z: number) => {
      v.set(x, y, z).applyQuaternion(q);
      return [cx + v.x, cy + v.y, cz + v.z];
    };
    if (kind === STATIC_KIND.box || kind === STATIC_KIND.obb) {
      for (const [p0, p1] of BOX_EDGES) pos.push(...world(p0[0] * a, p0[1] * b, p0[2] * c), ...world(p1[0] * a, p1[1] * b, p1[2] * c));
    } else if(kind===STATIC_KIND.capsule){
      for(let k=0;k<seg;k++){
        const [x,z]=circle(k),[u,w]=circle(k+1);
        for(const y of [-b,b])pos.push(...world(x*a,y,z*a),...world(u*a,y,w*a));
        for(const sign of [-1,1]){
          const y=sign*b;
          if(k<seg/2)pos.push(...world(x*a,y+sign*z*a,0),...world(u*a,y+sign*w*a,0),...world(0,y+sign*z*a,x*a),...world(0,y+sign*w*a,u*a));
        }
        if(k%3===0)pos.push(...world(x*a,-b,z*a),...world(x*a,b,z*a))
      }
    } else if (kind === STATIC_KIND.cylinder) {
      // Two cap circles and eight side lines (axis = local Y).
      for (let k = 0; k < seg; k++) {
        const [c0, s0] = circle(k);
        const [c1, s1] = circle(k + 1);
        for (const y of [-b, b]) pos.push(...world(c0 * a, y, s0 * a), ...world(c1 * a, y, s1 * a));
        if (k % 3 === 0) pos.push(...world(c0 * a, -b, s0 * a), ...world(c0 * a, b, s0 * a));
      }
    } else if (kind === STATIC_KIND.sphere) {
      for (let k = 0; k < seg; k++) {
        const [c0, s0] = circle(k).map((x) => x * a);
        const [c1, s1] = circle(k + 1).map((x) => x * a);
        pos.push(cx + c0, cy, cz + s0, cx + c1, cy, cz + s1);
        pos.push(cx + c0, cy + s0, cz, cx + c1, cy + s1, cz);
        pos.push(cx, cy + c0, cz + s0, cx, cy + c1, cz + s1);
      }
    }
  }
  // Convex hulls: exact face outlines from Rust.
  for (const x of raw.convex_edges()) pos.push(x);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x3ee08f, depthTest: false, transparent: true, opacity: 0.8 }));
  lines.renderOrder = 10;
  lines.name = `static colliders (${count})`;
  return lines;
}

/**
 * Terrain triangles around a point (from the engine's heightfield, the
 * surface it actually collides with). Call `update(x, z)` to follow a target;
 * it only rebuilds when the target moved to another cell block.
 */
export class TerrainDebug {
  readonly lines: THREE.LineSegments;
  private key = '';
  private readonly engine: EngineBridge;
  private readonly radius: number;

  constructor(engine: EngineBridge, radius = 16) {
    this.engine = engine;
    this.radius = radius;
    this.lines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x5ab0ff, transparent: true, opacity: 0.55 }),
    );
    this.lines.name = 'terrain collider';
    this.lines.renderOrder = 9;
  }

  update(x: number, z: number): void {
    const key = `${Math.round(x / 4)},${Math.round(z / 4)}`;
    if (key === this.key) return;
    this.key = key;
    const data = this.engine.raw.terrain_lines(x, z, this.radius);
    // Lift a little against z-fighting with the rendered terrain.
    for (let i = 1; i < data.length; i += 3) data[i] += 0.03;
    this.lines.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(data, 3));
    this.lines.geometry = geo;
  }

  dispose(): void {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}

const BOX_EDGES: [[number, number, number], [number, number, number]][] = [];
for (const s of [-1, 1])
  for (const t of [-1, 1]) {
    BOX_EDGES.push([[-1, s, t], [1, s, t]], [[s, -1, t], [s, 1, t]], [[s, t, -1], [s, t, 1]]);
  }

/** Ring for a dynamic sphere collider (follows a target each frame). */
export function colliderRing(radius: number): THREE.LineLoop {
  const pts = Array.from({ length: 33 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  });
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x5aa9ff, depthTest: false }));
  ring.renderOrder = 11;
  return ring;
}

/** Marker gizmo: pole plus heading arrow (Forma `kind`, `position`, `yaw`). */
export function markerGizmo(kind: string, position: readonly number[], yaw: number): THREE.Object3D {
  const color = kind === 'spawn' ? 0xffc14d : 0xc77dff;
  const g = new THREE.Group();
  g.position.set(position[0], position[1], position[2]);
  g.rotation.y = yaw;
  const mat = new THREE.LineBasicMaterial({ color, depthTest: false });
  const geo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.5, 0),
    new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 0.05, 1.5),
    new THREE.Vector3(-0.3, 0.05, 1.1), new THREE.Vector3(0, 0.05, 1.5),
    new THREE.Vector3(0.3, 0.05, 1.1), new THREE.Vector3(0, 0.05, 1.5),
  ]);
  const lines = new THREE.LineSegments(geo, mat);
  lines.renderOrder = 12;
  g.add(lines);
  g.name = `marker ${kind}`;
  return g;
}
