// Camera system core types (M12). Pure data, no three.js: the runtime
// computes a `Pose`, the renderer adapter applies it to its camera.

export type V3 = [number, number, number];

/** What the camera follows. `yaw` 0 faces +Z (engine convention). */
export interface CameraSubject {
  vehicle?: import('./vehicle.ts').VehicleMotion;
  position: V3;
  yaw: number;
  /** Eye/look height above `position` (character: ~1.6, car: ~1.2). */
  height?: number;
}

/** Per-frame user input; deltas, not absolute values. */
export interface CameraInput {
  /** Look deltas in radians (mouse/stick). */
  lookX: number;
  lookY: number;
  /** Zoom steps (+ = out). */
  zoom: number;
  /** Free camera movement in camera space: x right, y up, z forward. */
  move?: V3;
  fast?: boolean;
}

export const NO_INPUT: CameraInput = { lookX: 0, lookY: 0, zoom: 0 };

export interface Pose {
  position: V3;
  /** Point the camera looks at. */
  look: V3;
  fov: number;
  /** Roll in radians (shake). */
  roll: number;
}

/**
 * Line-of-sight test: fraction 0..1 of the segment from → to that is free
 * for a sphere of `radius`. 1 = no obstacle.
 */
export type CameraCollide = (from: V3, to: V3, radius: number) => number;

export interface ModeContext {
  vehicleIntensity?: number;
  subject: CameraSubject | null;
  input: CameraInput;
  dt: number;
  collide?: CameraCollide;
}

export interface CameraMode {
  reset?(): void;
  constrain?(pose: Pose, subject: CameraSubject, dt: number, collide?: CameraCollide): void;
  readonly kind: string;
  /** Called when the mode becomes active; `from` is the current pose. */
  enter?(from: Pose, subject: CameraSubject | null): void;
  /** Writes position, look and the mode's base fov into `out`. */
  update(ctx: ModeContext, out: Pose): void;
}
