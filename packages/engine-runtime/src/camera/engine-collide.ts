// Camera collision against the engine's static colliders and terrain.
import type { CameraCollide } from './types.ts';

export interface RaycastRaw {
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): Float32Array | number[];
}

/**
 * Line of sight via engine raycasts: the centre ray plus four rays offset
 * by `radius`, so the camera keeps that distance from walls. Returns the
 * free fraction of the segment.
 */
export function engineCollide(raw: RaycastRaw): CameraCollide {
  return (from, to, radius) => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const dz = to[2] - from[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return 1;
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;
    // Two axes perpendicular to the ray.
    let ax = -uz;
    let az = ux;
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    const bx = uy * az;
    const by = uz * ax - ux * az;
    const bz = -uy * ax;
    let best = len + radius;
    const offsets: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [s, t] of offsets) {
      const ox = from[0] + (ax * s + bx * t) * radius * 0.7;
      const oy = from[1] + by * t * radius * 0.7;
      const oz = from[2] + (az * s + bz * t) * radius * 0.7;
      const hit = raw.raycast(ox, oy, oz, ux, uy, uz, len + radius);
      if (hit.length >= 2 && hit[1] < best) best = hit[1];
    }
    return Math.max(0, Math.min(1, (best - radius) / len));
  };
}
