// Minimal GLB reader for tooling: JSON chunk plus float accessors.
import { readFileSync } from 'node:fs';

export interface Glb {
  json: {
    asset: { copyright?: string; extras?: Record<string, unknown> };
    nodes: { name?: string }[];
    skins?: { joints: number[] }[];
    animations?: { name: string; samplers: { input: number; output: number }[]; channels: { sampler: number; target: { node: number; path: string } }[]; extras?: { loop?: boolean } }[];
    accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; max?: number[] }[];
    bufferViews: { byteOffset?: number; byteLength: number }[];
  };
  bin: Uint8Array;
}

export function readGlb(path: string): Glb {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('GLB_INVALID');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = buf.readUInt32LE(20 + jsonLen);
  return { json, bin: new Uint8Array(buf.buffer, buf.byteOffset + binStart, binLen) };
}

const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Float accessor as a flat array (only componentType 5126). */
export function floats(g: Glb, index: number): Float32Array {
  const a = g.json.accessors[index];
  if (a.componentType !== 5126) throw new Error('GLB_ACCESSOR_NOT_FLOAT');
  const v = g.json.bufferViews[a.bufferView];
  const off = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const n = a.count * SIZE[a.type];
  return new Float32Array(g.bin.slice(off, off + n * 4).buffer);
}
