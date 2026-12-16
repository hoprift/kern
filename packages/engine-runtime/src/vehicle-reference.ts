// TypeScript reference implementation of the Rust vehicle model
// (crates/engine-core/src/vehicle.rs, `step_vehicle` + Euler position
// integration in `Engine::step`). Same formulas, same order.
//
// Differences by design: JS computes in f64, Rust in f32, and Math.sin/
// cos/tan/exp differ from Rust's libm in the last bits. Results therefore
// agree closely but not bit-exactly; comparisons use tolerances.

import { VEHICLE_PARAMS } from './vehicle-params.ts';

export const HANDBRAKE = 1;

/** Struct-of-arrays state for `count` vehicles (cache friendly, no objects per tick). */
export class ReferenceVehicles {
  readonly count: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly vx: Float64Array;
  readonly vz: Float64Array;
  readonly yaw: Float64Array;
  readonly steer: Float64Array;
  readonly yawRate: Float64Array;
  readonly forwardSpeed: Float64Array;
  readonly lateralSpeed: Float64Array;
  readonly drifting: Uint8Array;
  private readonly p: Float64Array;

  constructor(count: number, params: ArrayLike<number>) {
    this.count = count;
    this.x = new Float64Array(count);
    this.z = new Float64Array(count);
    this.vx = new Float64Array(count);
    this.vz = new Float64Array(count);
    this.yaw = new Float64Array(count);
    this.steer = new Float64Array(count);
    this.yawRate = new Float64Array(count);
    this.forwardSpeed = new Float64Array(count);
    this.lateralSpeed = new Float64Array(count);
    this.drifting = new Uint8Array(count);
    if (params.length !== VEHICLE_PARAMS.length) throw new Error('wrong parameter count');
    this.p = Float64Array.from(params);
  }

  place(i: number, x: number, z: number, yaw: number): void {
    this.x[i] = x;
    this.z[i] = z;
    this.yaw[i] = yaw;
  }

  /** One fixed tick for all vehicles with the same input. */
  step(inX: number, inY: number, actions: number, dt: number, surface?:{friction?:number;rollingResistance?:number}): void {
    // InputState::with_actions: clamp axis length to 1.
    const len = Math.hypot(inX, inY);
    if (len > 1) {
      inX /= len;
      inY /= len;
    }
    const [maxSpeed, engineAccel, brakeDecel, reverseAccel, maxReverse, rolling, drag, handbrakeDecel,
      wheelbase, maxSteer, steerFalloff, steerRate, grip0, driftGrip, slipThreshold, slideFactor, yawBoost] = this.p;
    const throttle = Math.max(inY, 0);
    const brake = Math.max(-inY, 0);
    const steerInput = Math.min(1, Math.max(-1, inX));
    const handbrake = (actions & HANDBRAKE) !== 0;

    for (let i = 0; i < this.count; i++) {
      let vx = this.vx[i];
      let vz = this.vz[i];
      let yaw = this.yaw[i];

      // 1. steering
      const speedBefore = vx * Math.sin(yaw) + vz * Math.cos(yaw);
      const limit = maxSteer / (1 + Math.abs(speedBefore) / steerFalloff);
      const maxDelta = steerRate * dt;
      const steer = this.steer[i] + Math.min(maxDelta, Math.max(-maxDelta, steerInput * limit - this.steer[i]));

      // 2. yaw
      let yawRate = (-speedBefore * Math.tan(steer)) / wheelbase;
      if (handbrake) yawRate *= 1 + yawBoost;
      yaw += yawRate * dt;

      // 3. decompose in new frame
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const sx = Math.cos(yaw);
      const sz = -Math.sin(yaw);
      let vf = vx * fx + vz * fz;
      let vs = vx * sx + vz * sz;

      // 4. longitudinal
      let accel = 0;
      let braking = 0;
      if (throttle > 0) {
        if (vf < -0.5) braking += brakeDecel * throttle;
        else accel += engineAccel * throttle * Math.max(1 - vf / maxSpeed, 0);
      }
      if (brake > 0) {
        if (vf > 0.5) braking += brakeDecel * brake;
        else if (vf > -maxReverse) accel -= reverseAccel * brake;
      }
      if (handbrake) braking += handbrakeDecel;
      braking += surface?.rollingResistance===undefined?rolling:9.81*surface.rollingResistance;
      accel -= drag * vf * Math.abs(vf);
      vf += accel * dt;
      const dv = braking * dt;
      vf = vf > 0 ? Math.max(vf - dv, 0) : Math.min(vf + dv, 0);
      if (brake > 0) vf = Math.max(vf, -maxReverse);
      if (throttle === 0 && brake === 0 && Math.abs(vf) < 0.05) vf = 0;

      // 5. lateral grip
      let grip = handbrake ? driftGrip : grip0;
      const sliding = handbrake || Math.abs(vs) > slipThreshold;
      if (sliding && !handbrake) grip *= slideFactor;
      grip *= surface?.friction??1;
      vs *= Math.exp(-grip * dt);

      vx = fx * vf + sx * vs;
      vz = fz * vf + sz * vs;

      // Engine::step integrates position after the vehicle update.
      this.x[i] += vx * dt;
      this.z[i] += vz * dt;
      this.vx[i] = vx;
      this.vz[i] = vz;
      this.yaw[i] = yaw;
      this.steer[i] = steer;
      this.yawRate[i] = yawRate;
      this.forwardSpeed[i] = vf;
      this.lateralSpeed[i] = vs;
      this.drifting[i] = sliding ? 1 : 0;
    }
  }
}
