// Renderer-free test track for the racing prototype. Simple geometry only;
// production tracks will come from Forma world packages.

import { addStatics, fitCar, setTerrain, VEHICLE_COLLIDER, VEHICLE_SPAN, type CollisionRaw, type StaticShapeInput, type TerrainHeights, type TerrainRaw } from './collision.ts';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type Obstacle = StaticShapeInput;

import {installGround,type GroundPacket} from './forma/ground.ts'
import { MATERIALS, type MaterialId } from './materials.ts'
export const MATERIAL_SETUP = 5
export const WHEEL_SETUP = 6
export type WheelCourse = 'split' | 'ramp';
export const PROFILE_SETUP=4
export interface TrackLayout {
  wheelCourse?: WheelCourse;
  profile?:import('./forma/profile.ts').Profile;
  zones?:import('./forma/package.ts').EngineStaticCollider[];
  markers?:import('./forma/package.ts').FormaMarker[];
  halfExtent: number;
  spawn: Pose;
  obstacles: Obstacle[];
  /** Optional terrain (Forma heightfield); vehicles ride on its surface. */
  terrain?: TerrainHeights | null;
  /** Centre line of the oval, for drawing. */
  centerLine: [number, number][];
  botLine?: [number,number][];
}

/**
 * An oval course (radii 60 × 36) bounded by pillars on the inside, a
 * chicane of crates on the back straight and walls around the area.
 */
export function testTrack(wheelCourse?: WheelCourse): TrackLayout {
  const half = 110;
  const obstacles: Obstacle[] = [];
  const rx = 60;
  const rz = 36;
  const centerLine: [number, number][] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    centerLine.push([Math.cos(a) * rx, Math.sin(a) * rz]);
  }
  // Inner pillars along the oval.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    obstacles.push({ kind: 'sphere', center: [Math.cos(a) * (rx - 12), 0.8, Math.sin(a) * (rz - 12)], radius: 0.8 });
  }
  // Crates as a chicane on the far straight (z ≈ −36).
  for (const [x, z] of [[-14, -33], [0, -39], [14, -33]] as const) {
    obstacles.push({ kind: 'box', center: [x, 1, z], half: [1.5, 1, 1.5] });
  }
  // Perimeter walls.
  const t = 1;
  const h = 1.5;
  obstacles.push(
    { kind: 'box', center: [0, h, -half + t], half: [half, h, t] },
    { kind: 'box', center: [0, h, half - t], half: [half, h, t] },
    { kind: 'box', center: [-half + t, h, 0], half: [t, h, half] },
    { kind: 'box', center: [half - t, h, 0], half: [t, h, half] },
  );
  // Start on the right side of the oval, heading along the course (+Z).
  let terrain: TerrainHeights | undefined;
  if (wheelCourse === 'ramp') {
    const n = 2 * half + 1;
    const heights = new Float32Array(n * n);
    for (let z = 10; z <= 22; z++) {
      for (let x = rx - 5; x <= rx + 5; x++) heights[(z + half) * n + x + half] = (z - 10) * 0.2;
    }
    terrain = { nx: n, nz: n, cell: 1, origin: [-half, -half], heights };
  }
  return { halfExtent: half, wheelCourse, terrain, spawn: { x: rx, y: 0.5, z: 0, yaw: 0 }, obstacles, centerLine,
    // Leave room inside the row of crates on the back straight.
    botLine: centerLine.map(([x,z]) => [x, Math.max(-29,z)]) };
}

/**
 * Version of the racing world setup. Replays store it (`ReplayMeta.setup`)
 * and are rebuilt with the version they were recorded with.
 * 1 = phase 1 (every obstacle blocks the vehicle), 2 = vehicle span
 * (`VEHICLE_SPAN`: floor slabs are driven over, overhead parts ignored).
 */
// v3 adds an opt-in course controller. Manual driving keeps its old state hashes.
export const RACING_SETUP = 3;

export interface RacingRaw extends CollisionRaw, TerrainRaw, GroundPacket {
  set_collider_obb(id:number,data:Float32Array):boolean;
  set_motion_options(slopes:boolean,sleep:boolean):void;
  enable_suspension?(id: number): boolean;
  set_route?(points: Float32Array): boolean;
  set_collider_span(id: number, base: number, step: number, height: number): boolean;
  spawn_vehicle(x: number, y: number, z: number, yaw: number): number;
  set_vehicle_params(id: number, p: Float32Array): boolean;
  set_collider_sphere(id: number, radius: number, restitution: number, planar: boolean): boolean;
}

/** Shared Forma collision and ground setup for drivers and pedestrians. */
export function setupTrack(raw:RacingRaw,track:TrackLayout,setup:number) {
  const {added,rejected}=addStatics(raw,track.obstacles)
  if(rejected.length)throw Error(rejected[0].code+' '+rejected[0].source)
  if(track.terrain)setTerrain(raw,track.terrain)
  if(track.profile&&setup>=PROFILE_SETUP)installGround(raw,track.profile,setup>=MATERIAL_SETUP)
  return added
}

/**
 * Builds the racing world in an engine: the track obstacles as static
 * colliders and one vehicle at the spawn pose,
 * optionally with custom parameters. Shared by the playground, replays and
 * tools so every frontend produces the same initial state hash.
 */
export function setupRacing(
  engine: { raw: RacingRaw },
  track: TrackLayout,
  vehicleParams?: ArrayLike<number>,
  setup: number = track.wheelCourse ? WHEEL_SETUP : track.profile?PROFILE_SETUP:RACING_SETUP,
  material?: MaterialId,
  carBox=false,
): number {
  if (setup >= 3) engine.raw.set_route?.(Float32Array.from((track.botLine ?? track.centerLine).flat()));
  const added=setupTrack(engine.raw,track,setup)
  const split = track.wheelCourse === 'split';
  if (material || split) {
    if (track.profile || track.terrain) throw Error('Materialwahl nur auf der Teststrecke');
    const h = track.halfExtent;
    setTerrain(engine.raw, { nx: 2, nz: 2, cell: h * 2, origin: [-h, -h], heights: new Float32Array(4) });
    const { friction, rollingResistance } = MATERIALS[material ?? 'grass'];
    const roads = split ? Float32Array.of(85,-h,50,85,h,50,MATERIALS.asphalt.friction,MATERIALS.asphalt.rollingResistance,0,0) : new Float32Array();
    const solids = new Float32Array(added * 3);
    for (let i = 0; i < solids.length; i += 3) solids[i] = solids[i + 1] = -1;
    if (!engine.raw.set_ground(solids, Float32Array.of(friction, rollingResistance), new Uint8Array(12), roads))
      throw Error('Testbelag abgelehnt');
  }
  const { x, y, z, yaw } = track.spawn;
  const id = engine.raw.spawn_vehicle(x, y, z, yaw);
  if (setup === WHEEL_SETUP && !engine.raw.enable_suspension?.(id)) throw Error('Radaufhängung nicht verfügbar');
  if (vehicleParams) engine.raw.set_vehicle_params(id, Float32Array.from(vehicleParams));
  engine.raw.set_collider_sphere(id, VEHICLE_COLLIDER.radius, VEHICLE_COLLIDER.restitution, true);
  if (setup >= 2) engine.raw.set_collider_span(id, VEHICLE_SPAN.base, VEHICLE_SPAN.step, VEHICLE_SPAN.height);
  if (carBox) {
    fitCar(engine.raw,id,yaw);
    if (track.terrain && setup!==WHEEL_SETUP) engine.raw.set_motion_options(true,false);
  }
  return id;
}
