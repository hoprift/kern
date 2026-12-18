import { MATERIALS } from './materials.ts';

export interface Motion {
  forwardSpeed: number;
  lateralSpeed: number;
  yaw: number;
  yawRate: number;
  steer: number;
  drifting: boolean;
  x: number;
  z: number;
}

export type Surface = (typeof MATERIALS)[keyof typeof MATERIALS];
export const tyreContact = () => ({
  surface: MATERIALS.asphalt as Surface, wet: 0,
  x: 0, y: 0, z: 0, load: 0, slip: 0, brake: 0, mark: 0, spray: 0, dust: 0, loose: false,
});
export type TyreContact = ReturnType<typeof tyreContact>;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

// Project the velocity at the wheel onto its lateral axis. This estimates
// visible scrub, not angular wheel speed or a force used by the integrator.
export function locateTyres(out: TyreContact[], m: Motion, y: number, base: number, data: Float32Array) {
  const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
  for (let i = 0; i < 4; i++) {
    const c = out[i], side = i % 2 ? -.95 : .95, front = i < 2 ? base : -base;
    const steer = i < 2 ? m.steer : 0;
    c.x = m.x + cos * side + sin * front;
    c.z = m.z - sin * side + cos * front;
    c.y = y - .5 + data[0] * front + data[1] * side + data[6 + 3*i];
    c.load = data[7 + 3*i];
    c.slip = Math.abs((m.lateralSpeed + front*m.yawRate) * Math.cos(steer)
      + (m.forwardSpeed - side*m.yawRate) * Math.sin(steer));
    c.brake = Math.max(0, -Math.sign(m.forwardSpeed)*data[4]);
    if (m.drifting && i >= 2) c.slip = Math.max(c.slip, 2.5);
  }
}

export function tyreResponse(c: TyreContact, surface: Surface, speed: number, wetness: number) {
  const load = clamp(4 * c.load), wet = surface.wet ? 1 : clamp(wetness);
  c.surface = surface;
  c.wet = wet;
  const moving = clamp((speed - 1) / 4) * load;
  const skid = clamp(Math.max((c.slip - 1.2) / 4, (c.brake - 5) / 6));
  c.loose = surface === MATERIALS.sand || surface === MATERIALS.grass;
  c.mark = moving * (c.loose ? .26 + .34*skid : skid * .78) * (1 - .55*wet);
  c.dust = moving * (1-wet) * surface.dust * ((c.loose ? 18 : 0) + skid*35);
  c.spray = moving * wet * Math.min(85, speed*3.5);
}
