// Camera modes. Each factory is a separate export so a game imports only
// the modes it uses. All distances in metres, angles in radians, rates in 1/s.
import { angleDelta, clamp, copy3, damp, direction } from './math.ts';
import { ChaseMotion } from './vehicle.ts';
import type { CameraMode, CameraSubject, ModeContext, Pose, V3 } from './types.ts';

function pivotOf(s: CameraSubject, heightOverride?: number): V3 {
  return [s.position[0], s.position[1] + (heightOverride ?? s.height ?? 1.5), s.position[2]];
}

/** Pulls a boom camera towards its pivot when the view is blocked. */
function boom(ctx: ModeContext, pivot: V3, dir: V3, length: number, radius: number, out: V3): number {
  const want: V3 = [pivot[0] - dir[0] * length, pivot[1] - dir[1] * length, pivot[2] - dir[2] * length];
  const f = ctx.collide ? clamp(ctx.collide(pivot, want, radius), 0, 1) : 1;
  const len = length * f;
  out[0] = pivot[0] - dir[0] * len;
  out[1] = pivot[1] - dir[1] * len;
  out[2] = pivot[2] - dir[2] * len;
  return len;
}

export interface ThirdPersonOptions {
  distance: number;
  minDistance: number;
  maxDistance: number;
  pitch: number;
  minPitch: number;
  maxPitch: number;
  /** Pivot height above the subject's feet. */
  height: number;
  /** Sideways offset of the pivot (over-the-shoulder), + = right. */
  shoulder: number;
  /** Pivot follow rate; collision pull-in is instant, push-out uses `recover`. */
  follow: number;
  recover: number;
  /** Auto-align behind the subject's heading when there is no look input (0 = off). */
  autoAlign: number;
  collisionRadius: number;
  fov: number;
  zoomStep: number;
}

export const THIRD_PERSON_DEFAULTS: ThirdPersonOptions = {
  distance: 5, minDistance: 1.5, maxDistance: 12, pitch: -0.3, minPitch: -1.2, maxPitch: 0.6,
  height: 1.6, shoulder: 0, follow: 14, recover: 4, autoAlign: 0, collisionRadius: 0.25, fov: 60, zoomStep: 0.8,
};

export function thirdPerson(opts: Partial<ThirdPersonOptions> = {}): CameraMode & { yaw: number; pitch: number; distance: number } {
  const o = { ...THIRD_PERSON_DEFAULTS, ...opts };
  const pivot: V3 = [0, 0, 0];
  let current = o.distance;
  let started = false;
  return {
    kind: 'third',
    yaw: 0,
    pitch: o.pitch,
    distance: o.distance,
    enter(from, subject) {
      started = false;
      if (subject) {
        // Keep the current viewing direction when switching in.
        const p = pivotOf(subject, o.height);
        const dx = p[0] - from.position[0];
        const dz = p[2] - from.position[2];
        if (Math.hypot(dx, dz) > 1e-3) this.yaw = Math.atan2(dx, dz);
        else this.yaw = subject.yaw;
      }
    },
    update(ctx, out) {
      const s = ctx.subject;
      if (!s) return;
      const target = pivotOf(s, o.height);
      if (!started) {
        copy3(pivot, target);
        started = true;
      }
      const k = damp(o.follow, ctx.dt);
      for (let i = 0; i < 3; i++) pivot[i] += (target[i] - pivot[i]) * k;
      const looking = ctx.input.lookX !== 0 || ctx.input.lookY !== 0;
      this.yaw -= ctx.input.lookX;
      this.pitch = clamp(this.pitch - ctx.input.lookY, o.minPitch, o.maxPitch);
      if (!looking && o.autoAlign > 0) this.yaw += angleDelta(this.yaw, s.yaw) * damp(o.autoAlign, ctx.dt);
      this.distance = clamp(this.distance + ctx.input.zoom * o.zoomStep, o.minDistance, o.maxDistance);
      const dir = direction(this.yaw, this.pitch);
      // Shoulder offset to the right of the view direction.
      const right: V3 = [-Math.cos(this.yaw), 0, Math.sin(this.yaw)];
      const p: V3 = [pivot[0] + right[0] * o.shoulder, pivot[1], pivot[2] + right[2] * o.shoulder];
      const free = boom(ctx, p, dir, this.distance, o.collisionRadius, out.position);
      // Pull in at once, ease back out.
      current = free < current ? free : current + (free - current) * damp(o.recover, ctx.dt);
      if (current < free - 1e-6) {
        out.position[0] = p[0] - dir[0] * current;
        out.position[1] = p[1] - dir[1] * current;
        out.position[2] = p[2] - dir[2] * current;
      }
      out.look[0] = p[0] + dir[0] * 10;
      out.look[1] = p[1] + dir[1] * 10;
      out.look[2] = p[2] + dir[2] * 10;
      out.fov = o.fov;
    },
  };
}

export interface FirstPersonOptions {
  eyeHeight: number;
  minPitch: number;
  maxPitch: number;
  fov: number;
  /** Follow the subject's heading instead of free look (vehicles). */
  lockYaw: boolean;
}

export function firstPerson(opts: Partial<FirstPersonOptions> = {}): CameraMode & { yaw: number; pitch: number } {
  const o: FirstPersonOptions = { eyeHeight: 1.6, minPitch: -1.4, maxPitch: 1.4, fov: 75, lockYaw: false, ...opts };
  return {
    kind: 'first',
    yaw: 0,
    pitch: 0,
    enter(from, subject) {
      const dx = from.look[0] - from.position[0];
      const dz = from.look[2] - from.position[2];
      this.yaw = Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : (subject?.yaw ?? 0);
      this.pitch = 0;
    },
    update(ctx, out) {
      const s = ctx.subject;
      if (!s) return;
      if (o.lockYaw) this.yaw = s.yaw;
      else this.yaw -= ctx.input.lookX;
      this.pitch = clamp(this.pitch - ctx.input.lookY, o.minPitch, o.maxPitch);
      const eye = pivotOf(s, (s.height ?? 1.6) * (o.eyeHeight / 1.6));
      copy3(out.position, eye);
      const d = direction(this.yaw, this.pitch);
      out.look[0] = eye[0] + d[0];
      out.look[1] = eye[1] + d[1];
      out.look[2] = eye[2] + d[2];
      out.fov = o.fov;
    },
  };
}

export interface ChaseOptions {
  distance: number;
  height: number;
  /** Look point ahead of the vehicle (m) and above it. */
  lookAhead: number;
  lookHeight: number;
  /** How fast the camera swings behind the heading. */
  yawFollow: number;
  positionFollow: number;
  collisionRadius: number;
  fov: number;
  minDistance: number;
  maxDistance: number;
  zoomStep: number;
}

export const CHASE_DEFAULTS: ChaseOptions = {
  distance: 8, height: 3.2, lookAhead: 4, lookHeight: 1, yawFollow: 5, positionFollow: 8,
  collisionRadius: 0.3, fov: 60, minDistance: 4, maxDistance: 20, zoomStep: 1,
};

/** Vehicle chase camera: swings behind the heading with lag. */
export function chase(opts: Partial<ChaseOptions> = {}): CameraMode & { yaw: number; distance: number } {
  const o = { ...CHASE_DEFAULTS, ...opts };
  const pos: V3 = [0, 0, 0];
  const motion = new ChaseMotion();
  const previous: V3 = [0,0,0];
  let clearance = 1;
  let started = false;
  return {
    kind: 'chase',
    yaw: 0,
    distance: o.distance,
    reset() {
      motion.reset();
      started = false;
      clearance = 1;
    },
    enter() { this.reset!(); },
    constrain(pose, s, dt, collide) {
      const pivot: V3 = [s.position[0], s.position[1] + o.lookHeight, s.position[2]];
      const free = collide ? clamp(collide(pivot,pose.position,o.collisionRadius),0,1) : 1;
      // Pull in instantly, then ease out to avoid popping at pillars.
      clearance = Math.min(free,clearance+(1-clearance)*damp(4,dt));
      for (let i=0;i<3;i++) pose.position[i] = pivot[i]+(pose.position[i]-pivot[i])*clearance;
    },
    update(ctx, out) {
      const s = ctx.subject;
      if (!s) return;
      if (s.vehicle) motion.update(s.vehicle,ctx.dt,ctx.vehicleIntensity ?? 1);
      else motion.reset();
      if (!started) this.yaw = s.yaw;
      this.yaw += angleDelta(this.yaw, s.yaw+motion.drift) * damp(o.yawFollow, ctx.dt);
      this.distance = clamp(this.distance + ctx.input.zoom * o.zoomStep, o.minDistance, o.maxDistance);
      const back: V3 = [Math.sin(this.yaw), 0, Math.cos(this.yaw)];
      const distance = Math.min(o.maxDistance,this.distance+motion.distance);
      const want: V3 = [s.position[0] - back[0] * distance, s.position[1] + o.height, s.position[2] - back[2] * distance];
      // Follow horizontal translation directly. Smoothing world coordinates
      // would add a speed-dependent lag and overtake the car in reverse.
      if (started && s.vehicle) {
        pos[0] += s.position[0]-previous[0];
        pos[2] += s.position[2]-previous[2];
      }
      copy3(previous,s.position);
      if (!started) {
        copy3(pos, want);
        started = true;
      }
      const k = damp(o.positionFollow, ctx.dt);
      for (let i = 0; i < 3; i++) pos[i] += (want[i] - pos[i]) * k;
      copy3(out.position,pos);
      out.position[1] += motion.lift;
      const aim = this.yaw + motion.turn;
      out.look[0] = s.position[0] + Math.sin(aim) * o.lookAhead;
      out.look[1] = s.position[1] + o.lookHeight + motion.lift*.25;
      out.look[2] = s.position[2] + Math.cos(aim) * o.lookAhead;
      out.fov = o.fov;
      if (ctx.collide) this.constrain!(out,s,ctx.dt,ctx.collide);
    },
  };
}

export interface OrbitOptions {
  distance: number;
  minDistance: number;
  maxDistance: number;
  yaw: number;
  pitch: number;
  minPitch: number;
  maxPitch: number;
  /** Auto rotation in rad/s. */
  autoRotate: number;
  /** Orbit centre when there is no subject. */
  center: V3;
  fov: number;
  zoomStep: number;
}

/** Orbit around the subject (or a fixed centre). `top` is a preset of this. */
export function orbit(opts: Partial<OrbitOptions> = {}): CameraMode & { yaw: number; pitch: number; distance: number } {
  const o: OrbitOptions = {
    distance: 12, minDistance: 2, maxDistance: 200, yaw: 0, pitch: -0.5, minPitch: -1.55, maxPitch: 0.2,
    autoRotate: 0, center: [0, 0, 0], fov: 55, zoomStep: 1.15, ...opts,
  };
  return {
    kind: 'orbit',
    yaw: o.yaw,
    pitch: o.pitch,
    distance: o.distance,
    update(ctx, out) {
      this.yaw += -ctx.input.lookX + o.autoRotate * ctx.dt;
      this.pitch = clamp(this.pitch - ctx.input.lookY, o.minPitch, o.maxPitch);
      // Multiplicative zoom feels uniform at any distance.
      this.distance = clamp(this.distance * Math.pow(o.zoomStep, ctx.input.zoom), o.minDistance, o.maxDistance);
      const c: V3 = ctx.subject ? pivotOf(ctx.subject, 0.5) : o.center;
      const d = direction(this.yaw, this.pitch);
      out.position[0] = c[0] - d[0] * this.distance;
      out.position[1] = c[1] - d[1] * this.distance;
      out.position[2] = c[2] - d[2] * this.distance;
      copy3(out.look, c);
      out.fov = o.fov;
    },
  };
}

export interface FreeOptions {
  speed: number;
  fastFactor: number;
  fov: number;
}

/** Free fly camera, independent of the subject. */
export function free(opts: Partial<FreeOptions> = {}): CameraMode & { yaw: number; pitch: number; position: V3 } {
  const o: FreeOptions = { speed: 12, fastFactor: 4, fov: 60, ...opts };
  return {
    kind: 'free',
    yaw: 0,
    pitch: 0,
    position: [0, 5, -10],
    enter(from: Pose) {
      copy3(this.position, from.position);
      const dx = from.look[0] - from.position[0];
      const dy = from.look[1] - from.position[1];
      const dz = from.look[2] - from.position[2];
      this.yaw = Math.atan2(dx, dz);
      this.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
    update(ctx, out) {
      this.yaw -= ctx.input.lookX;
      this.pitch = clamp(this.pitch - ctx.input.lookY, -1.5, 1.5);
      const f = direction(this.yaw, this.pitch);
      const r: V3 = [-Math.cos(this.yaw), 0, Math.sin(this.yaw)];
      const m = ctx.input.move ?? [0, 0, 0];
      const v = o.speed * (ctx.input.fast ? o.fastFactor : 1) * ctx.dt;
      for (let i = 0; i < 3; i++) this.position[i] += (r[i] * m[0] + f[i] * m[2]) * v + (i === 1 ? m[1] * v : 0);
      copy3(out.position, this.position);
      out.look[0] = this.position[0] + f[0];
      out.look[1] = this.position[1] + f[1];
      out.look[2] = this.position[2] + f[2];
      out.fov = o.fov;
    },
  };
}
