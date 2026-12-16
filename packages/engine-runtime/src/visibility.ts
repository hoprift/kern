import type { Snapshot } from './engine-bridge.ts';

export interface Plane {
  normal: { x: number; y: number; z: number };
  constant: number;
}
export interface Position {
  x: number;
  y: number;
  z: number;
}

/** Compact visible indices into two stable lists. Planes must be normalized.
 * Uses conservative sphere bounds, including per-instance non-uniform scale. */
export class Visibility {
  readonly near: Uint32Array;
  readonly far: Uint32Array;
  nearCount = 0;
  farCount = 0;
  constructor(capacity: number) {
    this.near = new Uint32Array(capacity);
    this.far = new Uint32Array(capacity);
  }
  classify(s: Snapshot, eye: Position, planes: readonly Plane[], lod: number, radius: number) {
    if (s.stride !== 16 || s.count > this.near.length || s.data.length < s.count * 16) throw Error('VISIBILITY_LAYOUT');
    this.nearCount = this.farCount = 0;
    const m = s.data;
    items: for (let i = 0; i < s.count; i++) {
      const j = i * 16,
        x = m[j + 12],
        y = m[j + 13],
        z = m[j + 14];
      if (planes.length) {
        const r =
          radius *
          Math.sqrt(
            Math.max(
              m[j] ** 2 + m[j + 1] ** 2 + m[j + 2] ** 2,
              m[j + 4] ** 2 + m[j + 5] ** 2 + m[j + 6] ** 2,
              m[j + 8] ** 2 + m[j + 9] ** 2 + m[j + 10] ** 2,
            ),
          );
        for (let k = 0; k < planes.length; k++) {
          const p = planes[k],
            n = p.normal;
          if (n.x * x + n.y * y + n.z * z + p.constant < -r) continue items;
        }
      }
      if ((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 <= lod * lod) this.near[this.nearCount++] = i;
      else this.far[this.farCount++] = i;
    }
  }
}
