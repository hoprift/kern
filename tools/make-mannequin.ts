// Generates the engine's own test mannequin as a skinned GLB with the clips
// Idle, Walk, Run, Jump, Fall, Land and Crouch. Everything here is authored
// in this file (CC0, no external assets). Deterministic output.
//
//   node tools/make-mannequin.ts [out.glb]
//
// Rig: 17 bones, Y up, faces +Z, feet at y = 0, height 1.8 m, `_L` = +X.
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type V3 = [number, number, number];
type Q = [number, number, number, number];

export const RIG_ID = 'engine.mannequin';
export const RIG_VERSION = 1;

interface BoneDef {
  name: string;
  parent: string | null;
  t: V3;
}

export const BONES: BoneDef[] = [
  { name: 'hips', parent: null, t: [0, 0.95, 0] },
  { name: 'spine', parent: 'hips', t: [0, 0.1, 0] },
  { name: 'chest', parent: 'spine', t: [0, 0.25, 0] },
  { name: 'neck', parent: 'chest', t: [0, 0.25, 0] },
  { name: 'head', parent: 'neck', t: [0, 0.08, 0] },
  ...(['L', 'R'] as const).flatMap((s): BoneDef[] => {
    const x = s === 'L' ? 1 : -1;
    return [
      { name: `upperArm_${s}`, parent: 'chest', t: [0.2 * x, 0.2, 0] },
      { name: `lowerArm_${s}`, parent: `upperArm_${s}`, t: [0, -0.28, 0] },
      { name: `hand_${s}`, parent: `lowerArm_${s}`, t: [0, -0.26, 0] },
      { name: `upperLeg_${s}`, parent: 'hips', t: [0.1 * x, -0.03, 0] },
      { name: `lowerLeg_${s}`, parent: `upperLeg_${s}`, t: [0, -0.45, 0] },
      { name: `foot_${s}`, parent: `lowerLeg_${s}`, t: [0, -0.4, 0] },
    ];
  }),
];

/** Boxes skinned rigidly to one bone: [bone, centre (bone space), half size, rgb]. */
const SKIN: [string, V3, V3, V3][] = [
  ['hips', [0, 0, 0], [0.16, 0.1, 0.1], [0.17, 0.19, 0.24]],
  ['spine', [0, 0.12, 0], [0.15, 0.12, 0.09], [0.25, 0.5, 0.85]],
  ['chest', [0, 0.12, 0], [0.19, 0.14, 0.11], [0.25, 0.5, 0.85]],
  ['neck', [0, 0.04, 0], [0.05, 0.05, 0.05], [0.94, 0.78, 0.63]],
  ['head', [0, 0.12, 0], [0.1, 0.12, 0.11], [0.94, 0.78, 0.63]],
  ['head', [0, 0.12, 0.12], [0.025, 0.03, 0.03], [0.85, 0.6, 0.45]],
  ...(['L', 'R'] as const).flatMap((s): [string, V3, V3, V3][] => [
    [`upperArm_${s}`, [0, -0.14, 0], [0.055, 0.14, 0.055], [0.25, 0.5, 0.85]],
    [`lowerArm_${s}`, [0, -0.13, 0], [0.045, 0.13, 0.045], [0.94, 0.78, 0.63]],
    [`hand_${s}`, [0, -0.05, 0], [0.04, 0.05, 0.025], [0.94, 0.78, 0.63]],
    [`upperLeg_${s}`, [0, -0.225, 0], [0.075, 0.225, 0.075], [0.17, 0.19, 0.24]],
    [`lowerLeg_${s}`, [0, -0.2, 0], [0.06, 0.2, 0.06], [0.17, 0.19, 0.24]],
    [`foot_${s}`, [0, -0.035, 0.05], [0.055, 0.035, 0.11], [0.35, 0.22, 0.15]],
  ]),
];

// --- Clips ------------------------------------------------------------------

type Pose = { rot: Record<string, V3>; hipsY?: number };
interface ClipDef {
  name: string;
  duration: number;
  loop: boolean;
  pose(t: number): Pose;
}

const TAU = Math.PI * 2;
const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

function legs(l: [number, number, number], r: [number, number, number]): Record<string, V3> {
  return {
    'upperLeg_L': [l[0], 0, 0], 'lowerLeg_L': [l[1], 0, 0], 'foot_L': [l[2], 0, 0],
    'upperLeg_R': [r[0], 0, 0], 'lowerLeg_R': [r[1], 0, 0], 'foot_R': [r[2], 0, 0],
  };
}

function gait(t: number, period: number, amp: number, knee: number, arm: number, elbow: number, lean: number, bob: number): Pose {
  const p = (TAU * t) / period;
  const s = Math.sin(p);
  // Thigh forward = −X rotation; knee bends during the swing (foot back = +X).
  const kL = knee * Math.max(0, Math.sin(p + 1.9));
  const kR = knee * Math.max(0, Math.sin(p + 1.9 + Math.PI));
  const tL = -amp * s;
  const tR = amp * s;
  return {
    rot: {
      ...legs([tL, kL, -(tL + kL) * 0.5], [tR, kR, -(tR + kR) * 0.5]),
      spine: [lean, 0.08 * s * amp, 0],
      chest: [0, -0.15 * s * amp, 0],
      'upperArm_L': [arm * s, 0, 0.06],
      'upperArm_R': [-arm * s, 0, -0.06],
      'lowerArm_L': [elbow, 0, 0],
      'lowerArm_R': [elbow, 0, 0],
    },
    hipsY: -bob * Math.cos(2 * p),
  };
}

export const CLIPS: ClipDef[] = [
  {
    name: 'Idle', duration: 2, loop: true,
    pose: (t) => {
      const s = Math.sin((TAU * t) / 2);
      return { rot: { chest: [0.03 * s, 0, 0], head: [-0.02 * s, 0, 0], 'upperArm_L': [0, 0, 0.08 + 0.02 * s], 'upperArm_R': [0, 0, -0.08 - 0.02 * s], 'lowerArm_L': [-0.15, 0, 0], 'lowerArm_R': [-0.15, 0, 0] }, hipsY: -0.008 * (1 - Math.cos((TAU * t) / 2)) };
    },
  },
  { name: 'Walk', duration: 1, loop: true, pose: (t) => gait(t, 1, 0.5, 0.7, 0.4, -0.3, 0.04, 0.025) },
  { name: 'Run', duration: 0.66, loop: true, pose: (t) => gait(t, 0.66, 0.9, 1.4, 0.75, -1.3, 0.22, 0.05) },
  {
    name: 'Jump', duration: 0.4, loop: false,
    pose: (t) => {
      const s = smooth(t / 0.4);
      return { rot: { ...legs([-0.7 * s, 1.1 * s, -0.4 * s], [-0.5 * s, 0.9 * s, -0.4 * s]), 'upperArm_L': [-2.2 * s, 0, 0.2], 'upperArm_R': [-2.2 * s, 0, -0.2], spine: [-0.1 * s, 0, 0] } };
    },
  },
  {
    name: 'Fall', duration: 1, loop: true,
    pose: (t) => {
      const w = Math.sin((TAU * t) / 1);
      return { rot: { ...legs([-0.35, 0.6, -0.2], [0.1, 0.3, -0.2]), 'upperArm_L': [-2.4 + 0.1 * w, 0, 0.35], 'upperArm_R': [-2.4 - 0.1 * w, 0, -0.35], 'lowerArm_L': [-0.3, 0, 0], 'lowerArm_R': [-0.3, 0, 0] } };
    },
  },
  {
    name: 'Land', duration: 0.35, loop: false,
    pose: (t) => {
      const d = Math.sin(Math.PI * Math.min(1, t / 0.35));
      return { rot: { ...legs([-0.9 * d, 1.6 * d, -0.7 * d], [-0.9 * d, 1.6 * d, -0.7 * d]), spine: [0.3 * d, 0, 0], 'upperArm_L': [-0.4 * d, 0, 0.3 * d], 'upperArm_R': [-0.4 * d, 0, -0.3 * d] }, hipsY: -0.25 * d };
    },
  },
  {
    name: 'Crouch', duration: 2, loop: true,
    pose: (t) => {
      const s = Math.sin((TAU * t) / 2);
      return { rot: { ...legs([-1.2, 1.9, -0.7], [-1.2, 1.9, -0.7]), spine: [0.35 + 0.02 * s, 0, 0], head: [-0.3, 0, 0], 'upperArm_L': [-0.5, 0, 0.1], 'upperArm_R': [-0.5, 0, -0.1], 'lowerArm_L': [-0.6, 0, 0], 'lowerArm_R': [-0.6, 0, 0] }, hipsY: -0.4 };
    },
  },
];

// --- glTF writer --------------------------------------------------------------

function quatXYZ([x, y, z]: V3): Q {
  // Euler XYZ (three.js default order) → quaternion.
  const [c1, c2, c3] = [Math.cos(x / 2), Math.cos(y / 2), Math.cos(z / 2)];
  const [s1, s2, s3] = [Math.sin(x / 2), Math.sin(y / 2), Math.sin(z / 2)];
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}

class Bin {
  parts: Uint8Array[] = [];
  length = 0;
  views: { buffer: 0; byteOffset: number; byteLength: number; target?: number }[] = [];
  add(data: ArrayBufferView, target?: number): number {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) {
      this.parts.push(new Uint8Array(pad));
      this.length += pad;
    }
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
    this.parts.push(bytes);
    this.length += bytes.byteLength;
    return this.views.length - 1;
  }
  concat(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.length / 4) * 4);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.byteLength;
    }
    return out;
  }
}

export function buildMannequin(): Uint8Array {
  const bin = new Bin();
  const accessors: object[] = [];
  const acc = (data: Float32Array | Uint8Array | Uint16Array, type: string, componentType: number, count: number, target?: number, minmax = false) => {
    const view = bin.add(data, target);
    const a: Record<string, unknown> = { bufferView: view, componentType, count, type };
    if (minmax) {
      const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type] ?? 1;
      const min = Array(n).fill(Infinity);
      const max = Array(n).fill(-Infinity);
      for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) {
        min[k] = Math.min(min[k], data[i * n + k]);
        max[k] = Math.max(max[k], data[i * n + k]);
      }
      Object.assign(a, { min, max });
    }
    accessors.push(a);
    return accessors.length - 1;
  };

  const index = new Map(BONES.map((b, i) => [b.name, i]));
  const world = new Map<string, V3>();
  for (const b of BONES) {
    const p = b.parent ? world.get(b.parent)! : ([0, 0, 0] as V3);
    world.set(b.name, [p[0] + b.t[0], p[1] + b.t[1], p[2] + b.t[2]]);
  }

  // Mesh: 24 vertices per box (flat normals), rigid weights.
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const idx: number[] = [];
  const faces: [V3, V3, V3][] = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  ];
  for (const [bone, c, h, rgb] of SKIN) {
    const w = world.get(bone)!;
    const j = index.get(bone)!;
    for (const [n, u, v] of faces) {
      const base = pos.length / 3;
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        for (let k = 0; k < 3; k++) pos.push(w[k] + c[k] + (n[k] + u[k] * su + v[k] * sv) * h[k]);
        nrm.push(...n);
        col.push(...rgb);
        joints.push(j, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const nv = pos.length / 3;
  const ARRAY = 34962;
  const ELEMENT = 34963;
  const attributes = {
    POSITION: acc(new Float32Array(pos), 'VEC3', 5126, nv, ARRAY, true),
    NORMAL: acc(new Float32Array(nrm), 'VEC3', 5126, nv, ARRAY),
    COLOR_0: acc(new Float32Array(col), 'VEC3', 5126, nv, ARRAY),
    JOINTS_0: acc(new Uint8Array(joints), 'VEC4', 5121, nv, ARRAY),
    WEIGHTS_0: acc(new Float32Array(weights), 'VEC4', 5126, nv, ARRAY),
  };
  const indices = acc(new Uint16Array(idx), 'SCALAR', 5123, idx.length, ELEMENT);

  // Inverse bind matrices: bones carry no rotation at rest.
  const ibm = new Float32Array(BONES.length * 16);
  BONES.forEach((b, i) => {
    const w = world.get(b.name)!;
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1], i * 16);
  });
  const ibmAcc = acc(ibm, 'MAT4', 5126, BONES.length);

  // Animations: sampled at 30 fps, rotation per bone + hips translation.
  const animations = CLIPS.map((clip) => {
    const frames = Math.max(2, Math.round(clip.duration * 30) + 1);
    const times = new Float32Array(frames).map((_, f) => (f / (frames - 1)) * clip.duration);
    const input = acc(times, 'SCALAR', 5126, frames, undefined, true);
    const poses = Array.from(times, (t) => clip.pose(clip.loop && t >= clip.duration ? 0 : t));
    const samplers: object[] = [];
    const channels: object[] = [];
    BONES.forEach((b, i) => {
      const q = new Float32Array(frames * 4);
      poses.forEach((p, f) => q.set(quatXYZ(p.rot[b.name] ?? [0, 0, 0]), f * 4));
      samplers.push({ input, output: acc(q, 'VEC4', 5126, frames), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: i, path: 'rotation' } });
    });
    const tr = new Float32Array(frames * 3);
    const hips = BONES[0].t;
    poses.forEach((p, f) => tr.set([hips[0], hips[1] + (p.hipsY ?? 0), hips[2]], f * 3));
    samplers.push({ input, output: acc(tr, 'VEC3', 5126, frames), interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: 0, path: 'translation' } });
    return { name: clip.name, samplers, channels, extras: { loop: clip.loop } };
  });

  const nodes: object[] = BONES.map((b) => ({
    name: b.name,
    translation: b.t,
    children: BONES.flatMap((c, i) => (c.parent === b.name ? [i] : [])),
  }));
  for (const n of nodes as { children: number[] }[]) if (!n.children.length) delete (n as { children?: number[] }).children;
  const meshNode = nodes.length;
  nodes.push({ name: 'Mannequin', mesh: 0, skin: 0 });
  const root = nodes.length;
  nodes.push({ name: 'MannequinRoot', children: [0, meshNode] });

  const json = {
    asset: { version: '2.0', generator: 'gameengine tools/make-mannequin.ts', copyright: 'CC0-1.0 (generated by the gameengine project)', extras: { rig: RIG_ID, rigVersion: RIG_VERSION } },
    scene: 0,
    scenes: [{ nodes: [root] }],
    nodes,
    meshes: [{ name: 'Mannequin', primitives: [{ attributes, indices, material: 0 }] }],
    materials: [{ name: 'Mannequin', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.7 } }],
    skins: [{ joints: BONES.map((_, i) => i), inverseBindMatrices: ibmAcc, skeleton: 0 }],
    animations,
    accessors,
    bufferViews: bin.views,
    buffers: [{ byteLength: Math.ceil(bin.length / 4) * 4 }],
  };
  let text = JSON.stringify(json);
  while (text.length % 4) text += ' ';
  const jsonBytes = new TextEncoder().encode(text);
  const binBytes = bin.concat();
  const total = 12 + 8 + jsonBytes.byteLength + 8 + binBytes.byteLength;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.byteLength, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  const b = 20 + jsonBytes.byteLength;
  dv.setUint32(b, binBytes.byteLength, true);
  dv.setUint32(b + 4, 0x004e4942, true);
  out.set(binBytes, b + 8);
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const out = resolve(process.argv[2] ?? `${root}/examples/web-demo/public/assets/mannequin.glb`);
  const bytes = buildMannequin();
  writeFileSync(out, bytes);
  console.log(`${out}: ${bytes.byteLength} bytes, ${BONES.length} bones, clips ${CLIPS.map((c) => c.name).join('/')}`);
}
