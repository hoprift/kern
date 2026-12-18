// Camera rig: runs one mode at a time and adds what all modes share:
// smooth transitions between modes, speed-dependent FOV, trauma shake.
import { clamp, copy3, damp, dist3, lerp, lerp3, smoothstep } from './math.ts';
import { NO_INPUT, type CameraCollide, type CameraInput, type CameraMode, type CameraSubject, type Pose, type V3 } from './types.ts';

export interface DynamicFov {
  /** Added fov (degrees) at `speed` m/s and above. */
  boost: number;
  speed: number;
  /** Smoothing rate of the fov change. */
  rate: number;
}

export interface ShakeOptions {
  /** Max offset (m) and roll (rad) at trauma 1. */
  amplitude: number;
  roll: number;
  frequency: number;
  /** Trauma decay per second. */
  decay: number;
  seed: number;
}

export interface RigOptions {
  fov?: Partial<DynamicFov>;
  shake?: Partial<ShakeOptions>;
  collide?: CameraCollide;
}

function newPose(): Pose {
  return { position: [0, 5, -10], look: [0, 0, 0], fov: 60, roll: 0 };
}

export class CameraRig {
  /** Final pose after transition, fov and shake. */
  readonly pose: Pose = newPose();
  mode: CameraMode;
  collide: CameraCollide | undefined;
  readonly fov: DynamicFov;
  readonly shakeOpts: ShakeOptions;
  /** Current trauma 0..1; offset scales with trauma². */
  trauma = 0;
  /** Subject speed (m/s), measured from its position per frame. */
  speed = 0;
  vehicleIntensity = 1;

  private readonly raw: Pose = newPose();
  private from: Pose | null = null;
  private blend = 1;
  private blendTime = 0;
  private fovExtra = 0;
  private time = 0;
  private lastSubject: V3 | null = null;

  constructor(mode: CameraMode, opts: RigOptions = {}) {
    this.mode = mode;
    this.collide = opts.collide;
    this.fov = { boost: 0, speed: 40, rate: 3, ...opts.fov };
    this.shakeOpts = { amplitude: 0.35, roll: 0.05, frequency: 18, decay: 1.5, seed: 1, ...opts.shake };
  }

  /** Switches the mode; blends from the current pose over `seconds`. */
  setMode(mode: CameraMode, seconds = 0.5, subject: CameraSubject | null = null): void {
    this.fovExtra = 0;
    mode.enter?.(this.pose, subject);
    this.from = seconds > 0 ? { position: [...this.pose.position], look: [...this.pose.look], fov: this.pose.fov, roll: 0 } : null;
    this.blendTime = seconds;
    this.blend = seconds > 0 ? 0 : 1;
    this.mode = mode;
  }

  get transitioning(): boolean {
    return this.blend < 1;
  }

  /** Clear follow history without losing the player's zoom setting. */
  resetChase(): void {
    if (this.mode.kind !== 'chase') return;
    this.mode.reset?.();
    this.from = this.lastSubject = null;
    this.blend = 1;
    this.fovExtra = this.speed = this.trauma = 0;
  }

  /** Adds shake trauma (e.g. 0.3 for a bump, 1 for a crash). */
  shake(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  update(dt: number, subject: CameraSubject | null, input: CameraInput = NO_INPUT): Pose {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    this.time += dt;
    const vehicle = this.mode.kind === 'chase' ? subject?.vehicle : undefined;
    const intensity = vehicle ? clamp(this.vehicleIntensity,0,1) : 1;
    if (subject) {
      if (vehicle && this.lastSubject && dist3(subject.position,this.lastSubject)>8) this.resetChase();
      if (this.lastSubject && dt > 0) {
        const v = dist3(subject.position, this.lastSubject) / dt;
        // Teleports (respawn, reset) are not speed.
        this.speed = v > 200 ? 0 : lerp(this.speed, v, damp(8, dt));
      }
      this.lastSubject = copy3(this.lastSubject ?? [0, 0, 0], subject.position);
      if (vehicle) this.speed = Math.hypot(vehicle.forward,vehicle.lateral);
    }
    this.mode.update({ subject, input, dt, vehicleIntensity:intensity,
      collide: this.mode.constrain ? undefined : this.collide }, this.raw);
    const p = this.pose;
    if (this.from && this.blend < 1) {
      this.blend = this.blend + dt / this.blendTime >= 1 - 1e-6 ? 1 : this.blend + dt / this.blendTime;
      const t = smoothstep(this.blend);
      lerp3(p.position, this.from.position, this.raw.position, t);
      lerp3(p.look, this.from.look, this.raw.look, t);
      p.fov = lerp(this.from.fov, this.raw.fov, t);
      if (this.blend >= 1) this.from = null;
    } else {
      copy3(p.position, this.raw.position);
      copy3(p.look, this.raw.look);
      p.fov = this.raw.fov;
    }
    // Dynamic FOV from subject speed.
    const want = intensity * this.fov.boost * clamp(this.speed / this.fov.speed, 0, 1);
    this.fovExtra += (want - this.fovExtra) * damp(this.fov.rate, dt);
    p.fov += this.fovExtra;
    // Trauma shake: smooth deterministic noise, offset ∝ trauma².
    p.roll = 0;
    if (this.trauma > 0) {
      const s = this.shakeOpts;
      const a = this.trauma * this.trauma;
      const t = this.time * s.frequency;
      const n = (k: number) => Math.sin(t * (1 + 0.37 * k) + s.seed * 12.9898 * k) * 0.6 + Math.sin(t * (2.13 + 0.21 * k) + s.seed * 78.233 * k) * 0.4;
      p.position[0] += n(1) * a * s.amplitude;
      p.position[1] += n(2) * a * s.amplitude;
      p.position[2] += n(3) * a * s.amplitude;
      p.roll = n(4) * a * s.roll;
      this.trauma = Math.max(0, this.trauma - s.decay * dt);
    }
    // Constrain the actual rendered pose, including transitions and shake.
    if (subject) this.mode.constrain?.(p,subject,dt,this.collide);
    return p;
  }

  /** Heading the camera looks along (0 = +Z), for camera-relative input. */
  get yaw(): number {
    return Math.atan2(this.pose.look[0] - this.pose.position[0], this.pose.look[2] - this.pose.position[2]);
  }
}
