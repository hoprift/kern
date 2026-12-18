import { clamp, damp, lerp, smoothstep } from './math.ts';

export interface VehicleMotion {
  forward: number;
  lateral: number;
  yawRate: number;
  time: number;
  /** Sum of wheel loads in units of static vehicle weight. */
  load?: number;
}

/** Visual offsets only. Keep the rear view stable while backing up. */
export class ChaseMotion {
  distance = 0;
  drift = 0;
  turn = 0;
  lift = 0;
  private previous = -1;
  private load = 0;
  private air = 0;
  private impact = 0;
  private hitTime = -1;

  reset() {
    this.distance = this.drift = this.turn = this.lift = 0;
    this.previous = this.hitTime = -1;
    this.load = this.air = this.impact = 0;
  }

  update(m: VehicleMotion, dt: number, strength: number) {
    if (!strength) { this.reset(); return; }
    const elapsed = m.time-this.previous;
    const continuous = this.previous >= 0 && elapsed >= 0 && elapsed <= .2;
    if (!continuous) this.reset();
    const speed = Math.hypot(m.forward,m.lateral);
    const forward = smoothstep(clamp(m.forward/7,0,1));
    const slip = Math.atan2(m.lateral,Math.max(3,m.forward));
    const drift = clamp(slip*.6,-.46,.46)*forward;
    const turn = clamp(m.yawRate*.32,-.38,.38)*forward;
    const pull = 2.2*smoothstep(clamp(speed/40,0,1));
    this.distance = lerp(this.distance,pull*strength,damp(3.5,dt));
    this.drift = lerp(this.drift,drift*strength,damp(6,dt));
    this.turn = lerp(this.turn,turn*strength,damp(7,dt));

    // Sample suspension only on new simulation ticks. A paused or repeated
    // frame cannot trigger an extra landing or advance its envelope.
    if (m.load !== undefined && continuous && elapsed > 0) {
      if (m.load < .01) this.air += elapsed;
      else {
        const landing = this.air >= .06 ? Math.min(.32,.08+this.air*.24+m.load*.02) : 0;
        const bump = clamp((m.load-this.load-.6)*.035,0,.09);
        if (landing || (bump && m.time-this.hitTime > .18)) {
          this.impact = Math.max(landing,bump);
          this.hitTime = m.time;
        }
        this.air = 0;
      }
    }
    const age = m.time-this.hitTime;
    this.lift = -this.impact*strength*Math.sin(22*age)*Math.exp(-7*age);
    this.load = m.load ?? 0;
    this.previous = m.time;
  }
}
