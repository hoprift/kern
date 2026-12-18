// M11: character controller bindings and a shared test course. The
// controller lives in Rust (`engine-core::controller`); this module only
// names the bits/arrays and builds worlds used by the playground and tests.

export const CHARACTER_ACTION = { jump: 1 << 1, run: 1 << 2, crouch: 1 << 3, directional: 1 << 4, variableJump: 1 << 11 } as const;

export const CHARACTER_FLAG = { grounded: 1, crouching: 2, stepped: 4, jumped: 8, landed: 16 } as const;

/** Order of the config array (`character_param_names` in wasm). */
export const CHARACTER_PARAMS = [
  'radius', 'height', 'crouch_height', 'walk_speed', 'run_speed', 'crouch_speed',
  'ground_accel', 'ground_decel', 'air_accel', 'jump_speed', 'gravity', 'step_height',
  'max_slope_deg', 'ground_snap', 'turn_rate', 'coyote_time', 'jump_buffer', 'kill_y',
] as const;
export type CharacterParam = (typeof CHARACTER_PARAMS)[number];
export type CharacterConfig = Record<CharacterParam, number>;

export const DEFAULT_CHARACTER: CharacterConfig = {
  radius: 0.35, height: 1.8, crouch_height: 1.1, walk_speed: 4, run_speed: 7, crouch_speed: 2,
  ground_accel: 40, ground_decel: 50, air_accel: 10, jump_speed: 6, gravity: 20, step_height: 0.35,
  max_slope_deg: 45, ground_snap: 0.3, turn_rate: 12, coyote_time: 0.1, jump_buffer: 0.12, kill_y: -50,
};

export function characterArray(c: Partial<CharacterConfig> = {}): Float32Array {
  const full = { ...DEFAULT_CHARACTER, ...c };
  return Float32Array.from(CHARACTER_PARAMS, (k) => full[k]);
}

export interface CharacterRaw {
  spawn_character(x: number, y: number, z: number, yaw: number, config: Float32Array): number;
  set_character_config(id: number, config: Float32Array): boolean;
  character_config(id: number): Float32Array;
  character_state(id: number): Float32Array;
  set_character_spawn(id: number, x: number, y: number, z: number, yaw: number): boolean;
  respawn_character(id: number): boolean;
  readonly last_error: string;
}

export interface CharacterState {
  velocity: [number, number, number];
  groundNormal: [number, number, number];
  yaw: number;
  airTime: number;
  height: number;
  grounded: boolean;
  crouching: boolean;
  stepped: boolean;
  jumped: boolean;
  landed: boolean;
  /** Horizontal speed in m/s. */
  speed: number;
}

export function readCharacter(raw: CharacterRaw, id: number): CharacterState | null {
  const s = raw.character_state(id);
  if (s.length < 10) return null;
  const f = s[9];
  return {
    velocity: [s[0], s[1], s[2]],
    groundNormal: [s[3], s[4], s[5]],
    yaw: s[6],
    airTime: s[7],
    height: s[8],
    grounded: (f & CHARACTER_FLAG.grounded) !== 0,
    crouching: (f & CHARACTER_FLAG.crouching) !== 0,
    stepped: (f & CHARACTER_FLAG.stepped) !== 0,
    jumped: (f & CHARACTER_FLAG.jumped) !== 0,
    landed: (f & CHARACTER_FLAG.landed) !== 0,
    speed: Math.hypot(s[0], s[2]),
  };
}

/**
 * Camera-relative stick → engine world input. `cameraYaw` is the heading
 * the camera looks along (0 = +Z, like vehicles). Engine input y = −Z.
 */
export function cameraRelativeInput(x: number, y: number, cameraYaw: number): [number, number] {
  const s = Math.sin(cameraYaw);
  const c = Math.cos(cameraYaw);
  // forward = (s, c) in XZ, right = (−c, s)
  const wx = -c * x + s * y;
  const wz = s * x + c * y;
  return [wx, -wz];
}

// --- Test course ------------------------------------------------------

export interface CourseRaw extends CharacterRaw {
  set_shuttle?(id: number): boolean;
  add_static_box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw: number): number;
  add_static_obb(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, qx: number, qy: number, qz: number, qw: number): number;
  add_static_cylinder(cx: number, cy: number, cz: number, radius: number, halfHeight: number, qx: number, qy: number, qz: number, qw: number): number;
  set_terrain(nx: number, nz: number, cell: number, ox: number, oz: number, heights: Float32Array, holes: Uint8Array): boolean;
}

export interface CourseItem {
  kind: 'box' | 'obb' | 'cylinder';
  label: string;
  c: [number, number, number];
  /** Half extents (box/obb) or [radius, halfHeight, 0] (cylinder). */
  h: [number, number, number];
  yaw?: number;
  /** Quaternion for obb. */
  q?: [number, number, number, number];
}

export interface Course {
  shuttleIndex?: number;
  items: CourseItem[];
  terrain: { nx: number; nz: number; cell: number; origin: [number, number]; heights: Float32Array };
  spawn: [number, number, number];
}

function rampQuat(deg: number): [number, number, number, number] {
  // Rotation around X so the ramp rises towards −Z (Forma tilt sign).
  const a = (deg * Math.PI) / 180 / 2;
  return [Math.sin(a), 0, 0, Math.cos(a)];
}

/**
 * Character course: floor, stairs (0.15/0.25/0.5 m), ramps (20/35/50°),
 * walls, a low tunnel (crouch), pillars, a gap to jump and rolling terrain
 * beyond z < −40. Deterministic, ~60 statics.
 */
export const COURSE_STARTS = {
  standard: 'Freier Parcours', stairs: 'Treppe · 25 cm', slope: 'Rampe · 20°', shuttle: 'Fahrplattform',
} as const;
export type CourseStart = keyof typeof COURSE_STARTS;

export function buildCourse(start: CourseStart = 'standard'): Course {
  const items: CourseItem[] = [];
  const box = (label: string, c: [number, number, number], h: [number, number, number], yaw = 0) => items.push({ kind: 'box', label, c, h, yaw });
  box('Boden', [0, -0.5, -10], [30, 0.5, 32]);
  // Stairs at x = −12: three flights with different rises.
  for (const [i, rise] of [0.15, 0.25, 0.5].entries()) {
    const x = -16 + i * 4;
    for (let k = 0; k < 6; k++) {
      const top = rise * (k + 1);
      box(`Treppe ${rise} m`, [x, top / 2, -6 - k * 0.5 - 2], [1.5, top / 2, 2]);
    }
  }
  // Ramps at x = 0..10.
  for (const [i, deg] of [20, 35, 50].entries()) {
    const a = (deg * Math.PI) / 180;
    const len = 8;
    const q = rampQuat(deg);
    const cx = -2 + i * 4.5;
    // Lower edge at z = −4 on the floor; the slab is 0.5 m thick.
    const cy = Math.sin(a) * len / 2 - Math.cos(a) * 0.25;
    const cz = -4 - Math.cos(a) * len / 2 - Math.sin(a) * 0.25;
    items.push({ kind: 'obb', label: `Rampe ${deg}°`, c: [cx, cy, cz], h: [1.8, 0.25, len / 2], q });
  }
  // Walls for wall sliding, a tunnel 1.4 m high, pillars, a jump gap.
  box('Wand', [16, 1.5, -10], [0.5, 1.5, 10]);
  box('Wand schräg', [10, 1.5, 6], [6, 1.5, 0.5], 0.5);
  box('Tunnel links', [20, 0.7, -2], [0.3, 0.7, 4]);
  box('Tunnel rechts', [23, 0.7, -2], [0.3, 0.7, 4]);
  box('Tunneldecke', [21.5, 1.65, -2], [1.8, 0.25, 4]);
  for (let k = 0; k < 4; k++) {
    items.push({ kind: 'cylinder', label: 'Säule', c: [-8 + k * 3, 1.5, 8], h: [0.4, 1.5, 0], q: [0, 0, 0, 1] });
  }
  const shuttleIndex = start === 'shuttle' ? items.length : undefined;
  box('Plattform A', [-20, 0.5, 12], [2, 0.5, 2]);
  box('Plattform B', [-14.5, 0.5, 12], [2, 0.5, 2]);
  box('Kiste', [4, 0.3, 10], [0.6, 0.3, 0.6], 0.3);
  box('Kiste hoch', [6, 0.6, 10], [0.6, 0.6, 0.6], 0.8);

  // Terrain beyond the floor's far end (z < −42), slightly below floor level at the seam.
  const nx = 65;
  const nz = 33;
  const cell = 1;
  const origin: [number, number] = [-32, -74];
  const heights = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const edge = Math.min(1, (nz - 1 - j) / 6); // flat at the seam
      heights[j * nx + i] = edge * (Math.sin(i * 0.25) * 1.2 + Math.cos(j * 0.3) * 0.8 + 0.8) - 0.02;
    }
  }
  const spawn: Record<CourseStart, [number, number, number]> = {
    standard: [0, 0.05, 4], stairs: [-12, 0, -4.5], slope: [-2, 0, -2.5], shuttle: [-20, 1, 12],
  };
  return { items, terrain: { nx, nz, cell, origin, heights }, spawn: spawn[start], shuttleIndex };
}

/** Adds the course to an engine; returns the number of rejected items. */
export function addCourse(raw: CourseRaw, course: Course): number {
  let rejected = 0;
  for (const [index, it] of course.items.entries()) {
    const [cx, cy, cz] = it.c;
    const [a, b, c] = it.h;
    let id = 0;
    if (it.kind === 'box') id = raw.add_static_box(cx, cy, cz, a, b, c, it.yaw ?? 0);
    else if (it.kind === 'obb') id = raw.add_static_obb(cx, cy, cz, a, b, c, ...(it.q ?? [0, 0, 0, 1]));
    else id = raw.add_static_cylinder(cx, cy, cz, a, b, ...(it.q ?? [0, 0, 0, 1]));
    if (!id) rejected++;
    else if (index === course.shuttleIndex && !raw.set_shuttle?.(id)) rejected++;
  }
  const t = course.terrain;
  if (!raw.set_terrain(t.nx, t.nz, t.cell, t.origin[0], t.origin[1], t.heights, new Uint8Array(0))) rejected++;
  return rejected;
}
