// Static collision helpers shared by scenes, replays and tools.
// The collision math lives in Rust (engine-core::collision); this only
// feeds shapes in and reads the debug export out.

/** Floats per static in the debug export: id kind cx cy cz a b c qx qy qz qw. */
export const STATIC_STRIDE = 12;
/** Kinds in the debug export. */
export const STATIC_KIND = { sphere: 0, box: 1, obb: 2, cylinder: 3, convex: 4, capsule:5 } as const;
/** Collider id the engine reports for terrain raycast hits. */
export const TERRAIN_COLLIDER_ID = 0xffffffff;

type V3 = readonly [number, number, number];
type Q = readonly [number, number, number, number];

export type StaticShapeInput =
  | { kind: 'box'; center: V3; half: V3; yaw?: number; source?: string }
  | { kind: 'obb'; center: V3; half: V3; rotation: Q; source?: string }
  | { kind: 'sphere'; center: V3; radius: number; source?: string }
  | { kind:'capsule';center:V3;radius:number;segment:number;rotation:Q;source?:string }
  | { kind: 'cylinder'; center: V3; radius: number; halfHeight: number; rotation: Q; source?: string }
  | { kind: 'convex'; points: readonly V3[]; source?: string };

/** Vehicle collider: planar sphere (response stays in the XZ plane). */
export const VEHICLE_COLLIDER = { radius: 1.2, restitution: 0.2 } as const;
/** Shared dimensions of the Playground bodywork, facing local +Z. */
export const CAR_SIZE = {width:1.8,length:4.2,axleHeight:.38,rideHeight:.5} as const;

export function fitCar(raw:{set_collider_obb(id:number,data:Float32Array):boolean},id:number,yaw:number) {
  const box=new Float32Array([CAR_SIZE.width/2,.49,CAR_SIZE.length/2,0,Math.sin(yaw/2),0,Math.cos(yaw/2)]);
  if (!raw.set_collider_obb(id,box)) throw Error('Fahrzeugkollision konnte nicht eingerichtet werden');
}
/**
 * Vertical band of the vehicle collider (racing setup 2+): obstacles up to
 * 0.3 m above the wheels are driven over, from 2 m up they pass overhead.
 * `base` = ride height (vehicle origin above the ground).
 */
export const VEHICLE_SPAN = { base: 0.5, step: 0.3, height: 2.0 } as const;

export interface CollisionRaw {
  add_static_boxes(data: Float32Array): number;
  add_static_box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw: number): number;
  add_static_sphere(cx: number, cy: number, cz: number, r: number): number;
  add_static_obb(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, qx: number, qy: number, qz: number, qw: number): number;
  add_static_capsule(cx:number,cy:number,cz:number,r:number,segment:number,qx:number,qy:number,qz:number,qw:number):number;
  add_static_cylinder(cx: number, cy: number, cz: number, r: number, hh: number, qx: number, qy: number, qz: number, qw: number): number;
  add_static_convex(points: Float32Array): number;
  readonly last_error: string;
}

export interface AddStaticsResult {
  added: number;
  /** Shapes the engine rejected, with its error code. */
  rejected: { index: number; source?: string; code: string }[];
}

/**
 * Adds static shapes: first all yaw boxes, then the other shapes, each in
 * input order. That order is the phase-1 order (boxes were batched first),
 * so ids and state hashes of existing replays stay valid. Rejected shapes
 * are reported with the engine's error code, never dropped silently.
 */
export function addStatics(raw: CollisionRaw, shapes: readonly StaticShapeInput[]): AddStaticsResult {
  const result: AddStaticsResult = { added: 0, rejected: [] };
  const order = shapes.map((s, i) => [s, i] as const);
  const sorted = [...order.filter(([s]) => s.kind === 'box'), ...order.filter(([s]) => s.kind !== 'box')];
  sorted.forEach(([s, index]) => {
    let id = 0;
    switch (s.kind) {
      case 'box':
        id = raw.add_static_box(s.center[0], s.center[1], s.center[2], s.half[0], s.half[1], s.half[2], s.yaw ?? 0);
        break;
      case 'obb':
        id = raw.add_static_obb(s.center[0], s.center[1], s.center[2], s.half[0], s.half[1], s.half[2], ...s.rotation);
        break;
      case 'sphere':
        id = raw.add_static_sphere(s.center[0], s.center[1], s.center[2], s.radius);
        break;
      case 'capsule':
        id=raw.add_static_capsule(...s.center,s.radius,s.segment,...s.rotation)
        break;
      case 'cylinder':
        id = raw.add_static_cylinder(s.center[0], s.center[1], s.center[2], s.radius, s.halfHeight, ...s.rotation);
        break;
      case 'convex':
        id = raw.add_static_convex(Float32Array.from(s.points.flat()));
        break;
    }
    if (id) result.added++;
    else result.rejected.push({ index, source: s.source, code: raw.last_error || 'COLLIDER_REJECTED' });
  });
  return result;
}

/** XZ radius and centre of a shape (for arena sizing). */
export function shapeExtentXZ(s: StaticShapeInput): { x: number; z: number; r: number } {
  switch (s.kind) {
    case 'sphere':
      return { x: s.center[0], z: s.center[2], r: s.radius };
    case 'capsule': return {x:s.center[0],z:s.center[2],r:s.segment+s.radius}
    case 'cylinder':
      return { x: s.center[0], z: s.center[2], r: Math.hypot(s.radius, s.halfHeight) };
    case 'box':
      return { x: s.center[0], z: s.center[2], r: Math.hypot(s.half[0], s.half[2]) };
    case 'obb':
      return { x: s.center[0], z: s.center[2], r: Math.hypot(...s.half) };
    case 'convex': {
      let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of s.points) {
        x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
        z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
      }
      return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
    }
  }
}

// --- Terrain ---------------------------------------------------------------

/** Terrain heights in Forma's layout (`TerrainData` has exactly these fields). */
export interface TerrainHeights {
  nx: number;
  nz: number;
  cell: number;
  origin: readonly [number, number];
  heights: Float32Array;
  holes?: Uint8Array | null;
}

export interface TerrainRaw {
  set_terrain(nx: number, nz: number, cell: number, ox: number, oz: number, heights: Float32Array, holes: Uint8Array): boolean;
  clear_terrain(): void;
  readonly last_error: string;
}

/** Hands the terrain to the engine. Throws with the engine's error code. */
export function setTerrain(raw: TerrainRaw, t: TerrainHeights): void {
  const ok = raw.set_terrain(t.nx, t.nz, t.cell, t.origin[0], t.origin[1], t.heights, t.holes ?? new Uint8Array(0));
  if (!ok) throw new Error(`Terrain abgelehnt: ${raw.last_error}`);
}
