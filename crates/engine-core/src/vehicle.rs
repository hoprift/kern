//! Arcade vehicle model.
//!
//! Deliberately simple and readable, meant to be extended later:
//! - kinematic bicycle model for yaw (wheelbase + steering angle),
//! - longitudinal forces: engine, brake, reverse, rolling resistance, drag
//!   (brake, handbrake and rolling resistance decelerate towards 0, never past it),
//! - lateral grip as exponential decay of sideways velocity,
//! - handbrake / sliding lowers grip → drifting.
//!
//! Conventions: Y up, the vehicle faces local +Z; `yaw` rotates +Z towards +X.
//! Input `x > 0` steers right, `y > 0` is throttle, `y < 0` brake/reverse.
//!
//! The math is duplicated 1:1 in `packages/engine-runtime/src/vehicle-reference.ts`
//! for Rust↔JS comparisons. Keep both in sync.

use glam::{Quat, Vec2};

use crate::input::InputState;

/// Tunable vehicle parameters (SI units).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct VehicleParams {
    /// Top speed forward (m/s).
    pub max_speed: f32,
    /// Engine acceleration at standstill (m/s²); fades towards `max_speed`.
    pub engine_accel: f32,
    /// Brake deceleration (m/s²).
    pub brake_decel: f32,
    /// Reverse acceleration (m/s²).
    pub reverse_accel: f32,
    /// Top speed backwards (m/s).
    pub max_reverse_speed: f32,
    /// Rolling resistance as constant deceleration (m/s²); never reverses.
    pub rolling_resistance: f32,
    /// Aerodynamic drag coefficient (1/m), proportional to speed².
    pub drag: f32,
    /// Extra deceleration while the handbrake is pulled (m/s²).
    pub handbrake_decel: f32,
    /// Distance between axles (m); larger → wider turns.
    pub wheelbase: f32,
    /// Maximum steering angle at standstill (rad).
    pub max_steer: f32,
    /// Speed at which the steering angle is halved (m/s).
    pub steer_falloff_speed: f32,
    /// How fast the steering angle follows the input (rad/s).
    pub steer_rate: f32,
    /// Lateral grip (1/s): how fast sideways velocity is removed.
    pub grip: f32,
    /// Lateral grip with handbrake pulled (1/s).
    pub drift_grip: f32,
    /// Sideways speed (m/s) above which tyres slide (grip × `slide_grip_factor`).
    pub slip_threshold: f32,
    /// Grip multiplier while sliding (0..1).
    pub slide_grip_factor: f32,
    /// Extra yaw rate while the handbrake is pulled (fraction).
    pub drift_yaw_boost: f32,
}

impl Default for VehicleParams {
    fn default() -> Self {
        Self {
            max_speed: 42.0,
            engine_accel: 16.0,
            brake_decel: 28.0,
            reverse_accel: 8.0,
            max_reverse_speed: 8.0,
            rolling_resistance: 0.6,
            drag: 0.0025,
            handbrake_decel: 6.0,
            wheelbase: 2.6,
            max_steer: 0.6,
            steer_falloff_speed: 18.0,
            steer_rate: 4.0,
            grip: 9.0,
            drift_grip: 1.2,
            slip_threshold: 4.0,
            slide_grip_factor: 0.55,
            drift_yaw_boost: 0.5,
        }
    }
}

/// Parameter names in array order (bridge, UI, replays, reference sim).
pub const VEHICLE_PARAM_NAMES: [&str; 17] = [
    "max_speed",
    "engine_accel",
    "brake_decel",
    "reverse_accel",
    "max_reverse_speed",
    "rolling_resistance",
    "drag",
    "handbrake_decel",
    "wheelbase",
    "max_steer",
    "steer_falloff_speed",
    "steer_rate",
    "grip",
    "drift_grip",
    "slip_threshold",
    "slide_grip_factor",
    "drift_yaw_boost",
];

impl VehicleParams {
    pub fn to_array(&self) -> [f32; 17] {
        [
            self.max_speed,
            self.engine_accel,
            self.brake_decel,
            self.reverse_accel,
            self.max_reverse_speed,
            self.rolling_resistance,
            self.drag,
            self.handbrake_decel,
            self.wheelbase,
            self.max_steer,
            self.steer_falloff_speed,
            self.steer_rate,
            self.grip,
            self.drift_grip,
            self.slip_threshold,
            self.slide_grip_factor,
            self.drift_yaw_boost,
        ]
    }

    /// Builds parameters from an array in [`VEHICLE_PARAM_NAMES`] order.
    /// Returns `None` for wrong length, non-finite or out-of-range values.
    pub fn from_slice(v: &[f32]) -> Option<Self> {
        let a: [f32; 17] = v.try_into().ok()?;
        if a.iter().any(|x| !x.is_finite() || *x < 0.0) {
            return None;
        }
        let p = Self {
            max_speed: a[0],
            engine_accel: a[1],
            brake_decel: a[2],
            reverse_accel: a[3],
            max_reverse_speed: a[4],
            rolling_resistance: a[5],
            drag: a[6],
            handbrake_decel: a[7],
            wheelbase: a[8],
            max_steer: a[9],
            steer_falloff_speed: a[10],
            steer_rate: a[11],
            grip: a[12],
            drift_grip: a[13],
            slip_threshold: a[14],
            slide_grip_factor: a[15],
            drift_yaw_boost: a[16],
        };
        let valid = p.max_speed > 0.0
            && p.wheelbase > 0.1
            && p.steer_falloff_speed > 0.0
            && p.max_steer < 1.5
            && p.slide_grip_factor <= 1.0;
        valid.then_some(p)
    }
}

/// Dynamic vehicle state that is not part of the generic transform/velocity.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct VehicleState {
    /// Heading around +Y (rad).
    pub yaw: f32,
    /// Current steering angle (rad, positive = right).
    pub steer: f32,
    /// Yaw rate of the last tick (rad/s).
    pub yaw_rate: f32,
    /// Speed along the heading (m/s, negative = reversing).
    pub forward_speed: f32,
    /// Sideways speed (m/s, positive = sliding towards local +X / left).
    pub lateral_speed: f32,
    /// True while the tyres slide (handbrake or slip above threshold).
    pub drifting: bool,
}

/// Vehicle component of an entity.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Vehicle {
    pub params: VehicleParams,
    pub state: VehicleState,
}

impl Vehicle {
    pub fn new(params: VehicleParams, yaw: f32) -> Self {
        Self {
            params,
            state: VehicleState {
                yaw,
                ..VehicleState::default()
            },
        }
    }

    pub fn rotation(&self) -> Quat {
        Quat::from_rotation_y(self.state.yaw)
    }
}

/// Forward unit vector (x, z) for a yaw angle.
pub fn forward(yaw: f32) -> Vec2 {
    Vec2::new(yaw.sin(), yaw.cos())
}

/// Local +X (vehicle's left side) in world (x, z) for a yaw angle.
pub fn side(yaw: f32) -> Vec2 {
    Vec2::new(yaw.cos(), -yaw.sin())
}

/// Advances one vehicle by `dt`. `velocity` is the planar world velocity
/// (x, z) and is updated in place; position integration happens in the engine.
pub fn step_vehicle(vehicle: &mut Vehicle, velocity: &mut Vec2, input: InputState, dt: f32) {
    step_on_surface(vehicle, velocity, input, dt, [-1.; 2])
}

pub(crate) fn step_on_surface(
    vehicle: &mut Vehicle,
    velocity: &mut Vec2,
    input: InputState,
    dt: f32,
    coeff: [f32; 2],
) {
    let p = vehicle.params;
    let s = &mut vehicle.state;
    let throttle = input.move_axis.y.max(0.0);
    let brake = (-input.move_axis.y).max(0.0);
    let steer_input = input.move_axis.x.clamp(-1.0, 1.0);
    let handbrake = input.has(InputState::ACTION_HANDBRAKE);

    // 1. Steering: angle limit shrinks with speed, angle follows input smoothly.
    let speed_before = velocity.dot(forward(s.yaw));
    let steer_limit = p.max_steer / (1.0 + speed_before.abs() / p.steer_falloff_speed);
    let steer_target = steer_input * steer_limit;
    let max_delta = p.steer_rate * dt;
    s.steer += (steer_target - s.steer).clamp(-max_delta, max_delta);

    // 2. Yaw from the bicycle model. Steering right (+) turns towards −X (yaw decreases).
    let mut yaw_rate = -speed_before * s.steer.tan() / p.wheelbase;
    if handbrake {
        yaw_rate *= 1.0 + p.drift_yaw_boost;
    }
    s.yaw += yaw_rate * dt;
    s.yaw_rate = yaw_rate;

    // 3. Decompose the (unchanged) world velocity in the new heading frame.
    let fwd = forward(s.yaw);
    let sd = side(s.yaw);
    let mut v_f = velocity.dot(fwd);
    let mut v_s = velocity.dot(sd);

    // 4. Longitudinal acceleration.
    let mut accel = 0.0;
    let mut braking = 0.0; // deceleration that must not reverse the direction
    if throttle > 0.0 {
        if v_f < -0.5 {
            braking += p.brake_decel * throttle;
        } else {
            accel += p.engine_accel * throttle * (1.0 - v_f / p.max_speed).max(0.0);
        }
    }
    if brake > 0.0 {
        if v_f > 0.5 {
            braking += p.brake_decel * brake;
        } else if v_f > -p.max_reverse_speed {
            accel -= p.reverse_accel * brake;
        }
    }
    if handbrake {
        braking += p.handbrake_decel;
    }
    braking += if coeff[1] >= 0.0 {
        9.81 * coeff[1]
    } else {
        p.rolling_resistance
    };
    accel -= p.drag * v_f * v_f.abs();
    v_f += accel * dt;
    // Braking decelerates towards zero but never flips the direction.
    let brake_dv = braking * dt;
    v_f = if v_f > 0.0 {
        (v_f - brake_dv).max(0.0)
    } else {
        (v_f + brake_dv).min(0.0)
    };
    if brake > 0.0 {
        // Reverse limiter: never exceed the reverse top speed.
        v_f = v_f.max(-p.max_reverse_speed);
    }
    if throttle == 0.0 && brake == 0.0 && v_f.abs() < 0.05 {
        v_f = 0.0;
    }

    // 5. Lateral grip: exponential decay of sideways velocity.
    let mut grip = if handbrake { p.drift_grip } else { p.grip };
    let sliding = handbrake || v_s.abs() > p.slip_threshold;
    if sliding && !handbrake {
        grip *= p.slide_grip_factor;
    }
    if coeff[0] >= 0.0 {
        grip *= coeff[0];
    }
    v_s *= (-grip * dt).exp();

    *velocity = fwd * v_f + sd * v_s;
    s.forward_speed = v_f;
    s.lateral_speed = v_s;
    s.drifting = sliding;
}

/// Independent 120 Hz road-frame observer. Optional 48-slot variant includes nitro, flight and one contact.
/// Position is arc length and signed lane offset. No feedback from measured poses.
pub fn road_tick(packet: &mut [f64]) -> bool {
    if !matches!(packet.len(), 36 | 48) || packet.iter().any(|a| !a.is_finite() || a.abs() > 1e8) {
        return false;
    }
    let mut extra = [0.; 12];
    if packet.len() == 48 {
        extra.copy_from_slice(&packet[36..]);
        if !(0.0..=100.).contains(&extra[0])
            || extra[1] <= 0.
            || extra[3] < 0.
            || extra[7] <= 0.
            || extra[10] < 0.
            || [extra[2], extra[5], extra[11]]
                .iter()
                .any(|&v| v != 0. && v != 1.)
        {
            return false;
        }
    }
    let [
        fuel,
        cap,
        button,
        height,
        vertical,
        flying,
        lip,
        gravity,
        dx,
        impulse,
        back,
        hard,
    ] = extra;
    let &[
        d,
        x,
        v,
        lateral,
        yaw,
        rate,
        steer,
        slip,
        transfer,
        lock,
        kick,
        drift,
        gear,
        shift,
        held,
        turbo,
        accel,
        brake,
        top,
        grip,
        response,
        drift_scale,
        rough,
        aero,
        input,
        throttle,
        pedal,
        hand,
        curve,
        grade,
        mu,
        drag,
        pull,
        left,
        right,
        pace,
    ] = &packet[..36]
    else {
        return false;
    };
    if left >= right
        || !(1.0..=5.).contains(&gear.abs())
        || gear.fract() != 0.
        || gear < -1.
        || v < 0.
        || accel <= 0.
        || brake <= 0.
        || response <= 0.
        || shift < 0.
        || turbo < 0.
        || mu <= 0.
        || drift_scale <= 0.
        || grip <= 0.
        || top <= 0.
        || pace <= 0.
        || !(0.0..=1.).contains(&rough)
        || aero < 0.
        || input.abs() > 1.
        || ![throttle, pedal, hand]
            .iter()
            .all(|n| (0.0..=1.).contains(n))
    {
        return false;
    }
    const DT: f64 = 1. / 120.;
    let damp = |a: f64, b: f64, k: f64| a + (b - a) * (1. - (-k * DT).exp());
    let smooth = |value: f64, lo: f64, hi: f64| {
        let t = ((value - lo) / (hi - lo)).clamp(0., 1.);
        t * t * (3. - 2. * t)
    };
    let mut gear = if v == 0. && pedal > 0. && throttle == 0. && held == 0. {
        -1.
    } else {
        gear
    };
    let reverse = gear < 0.;
    let sign = if reverse { -1. } else { 1. };
    let braking = if reverse { throttle } else { pedal };
    let gas = if braking > 0. {
        0.
    } else if reverse {
        pedal
    } else {
        throttle
    };
    let hand = hand > 0. && v > 13.;
    let mut shift = (shift - DT).max(0.);
    let boost = turbo > 0. && gas > 0. && !reverse;
    let manual = button > 0. && fuel > 0. && !boost && !reverse && braking == 0. && flying == 0.;
    let thrust = if gas == 0. && !manual {
        -5.6
    } else if shift >= 0.085 {
        -6.
    } else {
        accel * (1. - 0.82 * (v / 74.).powf(1.55)) * if manual { 1. } else { gas }
    };
    let dv = if reverse {
        if braking > 0. {
            -brake * braking
        } else if gas > 0. {
            accel * gas + 9.81 * grade
        } else {
            -7.
        }
    } else if braking > 0. {
        -brake * braking * mu.sqrt()
    } else {
        thrust
            + if manual {
                18.
            } else if boost {
                11.
            } else {
                -(v - top).max(0.) * 2.7
            }
            - 9.81 * grade
    };
    let loss = slip.abs()
        * if gas > 0. { 3.2 } else { 8. }
        * (0.88 + 0.12 * smooth(slip.abs(), 0.7, 0.95));
    let mut speed = if flying > 0. {
        v
    } else {
        (v + DT * (dv - loss - drag)).clamp(
            0.,
            if reverse {
                12.
            } else if manual {
                cap
            } else {
                top.max(v - 10. * DT)
            },
        )
    };
    let gears = [0., 17., 30., 44., 59.];
    if reverse {
        if speed == 0. && gas == 0. {
            gear = 1.;
        }
    } else if gear < 5. && speed >= gears[gear as usize] {
        gear += 1.;
        shift = 0.17;
    } else if gear > 1. && speed < gears[gear as usize - 1] - 2.5 {
        gear -= 1.;
        shift = 0.14;
    }
    let straight = (1. - smooth(curve.abs(), 0.001, 0.004)) * (1. - smooth(slip.abs(), 0.05, 0.2));
    let factor = if input * steer < 0. || input * slip < -0.1 {
        if slip.abs() > 0.2 {
            2.45
        } else {
            1.65 + 0.5 * straight
        }
    } else if input == 0. {
        1.35
    } else if steer.abs() < 0.24 && v > 32. {
        0.72 + 0.38 * straight
    } else {
        1.
    };
    let steer = damp(
        steer,
        input,
        response * factor * (1.15 - 0.32 * (v / 75.).min(1.)),
    );
    let transfer = damp(transfer, ((v - speed) / (16. * DT)).clamp(-1., 1.), 9.);
    let nose = 0.5 + 0.115 * transfer;
    let adhesion = grip * (mu + (1. - mu) * rough) * (1. + aero * (speed / 74.).powi(2));
    let power = if gas > 0. {
        ((speed - v) / DT).max(0.)
    } else {
        0.
    };
    let circle = |limit: f64, long: f64| {
        (limit * limit - long * long)
            .max((0.32 * limit).powi(2))
            .sqrt()
    };
    let front = circle(adhesion * nose, 0.61 * braking * brake + 0.38 * power);
    let rear = circle(
        adhesion * (1. - nose),
        0.39 * braking * brake + 0.62 * power,
    );
    let counter = steer * slip < -0.055;
    let initiate = hand && steer.abs() > 0.16 && !reverse;
    let mut drift = if initiate { steer.signum() } else { drift };
    let catching = counter && drift != steer.signum();
    let kick = if catching && steer.abs() > 0.52 {
        0.
    } else {
        ((if initiate { 0.16 } else { kick }) - DT).max(0.)
    };
    let target = if kick > 0. {
        drift
            * if hand {
                0.91 + 0.06 * gas
            } else {
                0.54 + 0.22 * gas
            }
    } else if drift != 0.
        && curve.abs() > 0.003
        && gas > 0.
        && slip.abs() > 0.28
        && steer.abs() > 0.08
        && !catching
    {
        drift * gas * (0.46 + 0.37 * steer.abs()) * drift_scale
    } else {
        drift = 0.;
        0.
    };
    let slip = damp(
        slip,
        target,
        if catching || target * slip < 0. {
            12.
        } else if kick > 0. {
            7.
        } else {
            4.7 / drift_scale
        },
    );
    let bias = slip * 0.63;
    let lock = damp(lock, bias, response * 0.55);
    let path = lateral.atan2(speed.max(12.));
    let axle = 1.35 * (sign * rate - curve * speed) / speed.max(12.);
    let turn = steer * (0.27 - 0.08 * smooth(speed, 10., 65.));
    let beta = sign * yaw - path - 0.14 * 3.85 * lateral / adhesion;
    let f = front * ((beta - axle + turn - lock * 0.84) * 10.).tanh();
    let r =
        rear * ((beta + axle + turn * 0.62 - lock * 0.82) * 10.).tanh() * (1. - 0.68 * slip.abs());
    let k = response * if catching { 1.45 } else { 1. };
    let rate = rate
        + DT * (sign * ((f - r) * 0.5 + (path * 0.88 + bias + steer * 0.078 - sign * yaw) * k * k)
            - 1.6 * k * rate);
    let yaw = (yaw + DT * rate).clamp(-1.05, 1.05);
    let demand = curve * speed * speed;
    let force = (speed / 12.).min(1.) * (f + r + pull);
    let mut lat = (lateral + DT * (demand + force)).clamp(-speed.min(32.), speed.min(32.));
    let excess = (demand.abs() - front - rear).max(0.);
    speed = (speed - DT * (0.39 * excess + (0.9 * excess).min(11.))).max(0.);
    let margin = (yaw.sin().abs() * 1.6).min((right - left) * 0.4);
    let next = x + lat * DT;
    let offset = next.clamp(left + margin, right - margin);
    if next != offset {
        speed *= 1. - 0.65 * smooth(lat.abs(), 1.5, 12.);
        lat = (-0.1 * lat).clamp(-2.7, 2.7);
    }
    let distance = d + sign
        * (speed * speed - lat * lat).max(0.4 * speed * speed).sqrt()
        * DT
        * if reverse { 1. } else { pace }
        / (1. + curve * offset).clamp(0.84, 1.16);
    let mut out = [
        distance,
        offset,
        speed,
        lat,
        yaw,
        rate,
        steer,
        slip,
        transfer,
        lock,
        kick,
        drift,
        gear,
        shift,
        pedal,
        if braking > 0. {
            0.
        } else {
            (turbo - DT).max(0.)
        },
    ];
    if packet.len() == 48 {
        if manual {
            extra[0] = (fuel - 29. * DT).max(0.);
        }
        let travel = distance - d;
        let launch = (0.0..6.).contains(&lip) && travel > lip;
        if flying > 0. || launch {
            extra[4] = if flying > 0. { vertical } else { speed * 0.16 } - gravity * DT;
            extra[3] = ((if flying > 0. { height } else { 1.6 }) + extra[4] * DT).max(0.);
            extra[5] = f64::from(extra[3] > 0.);
        } else {
            extra[3] = 1.6 * (1. - (lip - travel) / 20.).clamp(0., 1.).powi(2);
        }
        // External party collision impulse, applied once after the driving step.
        if dx != 0. || impulse != 0. || back != 0. || hard != 0. {
            out[0] -= if speed > 0. { sign * back } else { 0. };
            out[2] = (speed + sign * impulse).clamp(
                0.,
                if reverse {
                    12.
                } else if manual || boost {
                    cap
                } else {
                    top.max(speed)
                },
            );
            let side = dx.signum();
            let closing = -side * lat;
            if dx != 0. {
                out[1] = (offset + dx).clamp(left, right);
                let blocked = if dx > 0. {
                    out[1] >= right
                } else {
                    out[1] <= left
                };
                if blocked {
                    out[3] = side * (side * lat).max(0.);
                } else {
                    let bounce = if closing > 0. {
                        (0.45 + closing * 0.18).min(2.6)
                    } else {
                        0.
                    };
                    out[3] = side * (side * lat).max(bounce).max((dx.abs() * 2.).min(1.6));
                }
            }
            for _ in 0..(usize::from(hard > 0.) + usize::from(dx != 0. && closing > 5.)) {
                out[7] *= 0.25;
                out[9] *= 0.25;
                out[10] = 0.;
                out[11] = 0.;
            }
            if hard > 0. && impulse > 0. {
                out[5] += ((if dx != 0. { dx } else { steer }) * impulse * 0.06).clamp(-1., 1.);
            }
        }
        extra[8..].fill(0.);
    }
    if !out.iter().chain(&extra).all(|v| v.is_finite()) {
        return false;
    }
    packet[..16].copy_from_slice(&out);
    if packet.len() == 48 {
        packet[36..].copy_from_slice(&extra);
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    const DT: f32 = 1.0 / 60.0;

    struct Sim {
        vehicle: Vehicle,
        velocity: Vec2,
        position: Vec2,
    }

    impl Sim {
        fn new() -> Self {
            Self {
                vehicle: Vehicle::new(VehicleParams::default(), 0.0),
                velocity: Vec2::ZERO,
                position: Vec2::ZERO,
            }
        }

        fn run(&mut self, x: f32, y: f32, actions: u32, seconds: f32) {
            let input = InputState::with_actions(Vec2::new(x, y), actions);
            for _ in 0..(seconds / DT).round() as u32 {
                step_vehicle(&mut self.vehicle, &mut self.velocity, input, DT);
                self.position += self.velocity * DT;
            }
        }

        fn speed(&self) -> f32 {
            self.vehicle.state.forward_speed
        }
    }

    #[test]
    fn accelerates_forward_and_respects_top_speed() {
        let mut sim = Sim::new();
        sim.run(0.0, 1.0, 0, 1.0);
        assert!(sim.speed() > 8.0, "{}", sim.speed());
        assert!(sim.position.y > 3.0, "moves along +Z");
        sim.run(0.0, 1.0, 0, 30.0);
        assert!(sim.speed() < sim.vehicle.params.max_speed);
        assert!(sim.speed() > 25.0);
    }

    #[test]
    fn coasting_slows_down_to_a_stop() {
        let mut sim = Sim::new();
        sim.run(0.0, 1.0, 0, 3.0);
        let v = sim.speed();
        sim.run(0.0, 0.0, 0, 2.0);
        assert!(sim.speed() < v);
        sim.run(0.0, 0.0, 0, 60.0);
        assert_eq!(sim.speed(), 0.0);
    }

    #[test]
    fn brake_stops_then_reverses_with_limit() {
        let mut sim = Sim::new();
        sim.run(0.0, 1.0, 0, 3.0);
        sim.run(0.0, -1.0, 0, 0.5);
        assert!(
            sim.speed() >= 0.0,
            "braking must not flip direction instantly"
        );
        sim.run(0.0, -1.0, 0, 10.0);
        assert!(
            sim.speed() < -5.0,
            "reverses after stopping: {}",
            sim.speed()
        );
        assert!(sim.speed() >= -sim.vehicle.params.max_reverse_speed);
    }

    #[test]
    fn braking_distance_is_shorter_than_coasting() {
        let mut brake = Sim::new();
        brake.run(0.0, 1.0, 0, 4.0);
        let start = brake.position.y;
        let mut coast = Sim {
            vehicle: brake.vehicle,
            velocity: brake.velocity,
            position: brake.position,
        };
        brake.run(0.0, -1.0, 0, 2.0);
        coast.run(0.0, 0.0, 0, 2.0);
        assert!(brake.position.y - start < coast.position.y - start);
    }

    #[test]
    fn steering_right_turns_right() {
        let mut sim = Sim::new();
        sim.run(0.0, 1.0, 0, 1.0);
        sim.run(1.0, 1.0, 0, 0.5);
        assert!(sim.vehicle.state.yaw < 0.0, "yaw {}", sim.vehicle.state.yaw);
        assert!(sim.position.x < 0.0, "drives towards −X (right)");
    }

    #[test]
    fn steering_angle_shrinks_with_speed() {
        let mut slow = Sim::new();
        slow.run(0.0, 0.3, 0, 0.5);
        slow.run(1.0, 0.0, 0, 1.0);
        let mut fast = Sim::new();
        fast.run(0.0, 1.0, 0, 4.0);
        fast.run(1.0, 0.0, 0, 1.0);
        assert!(fast.vehicle.state.steer < slow.vehicle.state.steer);
    }

    #[test]
    fn material_coefficients_control_grip_and_rolling() {
        let run = |coeff| {
            let mut v = Vehicle::new(VehicleParams::default(), 0.);
            let mut speed = Vec2::new(1., 10.);
            step_on_surface(&mut v, &mut speed, InputState::default(), DT, coeff);
            speed
        };
        let free = run([0., 0.]);
        let drag = run([1., 0.2]);
        let default = run([-1.; 2]);
        assert!(free.x > drag.x && free.y > default.y && default.y > drag.y);
    }

    #[test]
    fn grip_removes_sideways_velocity() {
        let mut sim = Sim::new();
        sim.velocity = Vec2::new(5.0, 0.0); // pure sideways slide
        sim.run(0.0, 0.0, 0, 1.0);
        assert!(sim.vehicle.state.lateral_speed.abs() < 0.1);
    }

    #[test]
    fn handbrake_turn_drifts() {
        let corner = |actions| {
            let mut sim = Sim::new();
            sim.run(0.0, 1.0, 0, 3.0);
            sim.run(1.0, 1.0, actions, 0.6);
            sim.vehicle.state
        };
        let grip = corner(0);
        let drift = corner(InputState::ACTION_HANDBRAKE);
        assert!(drift.drifting);
        assert!(drift.lateral_speed.abs() > grip.lateral_speed.abs() * 2.0);
        assert!(drift.yaw < grip.yaw, "handbrake rotates the car further");
    }

    #[test]
    fn params_roundtrip_and_validation() {
        let p = VehicleParams::default();
        assert_eq!(VehicleParams::from_slice(&p.to_array()), Some(p));
        assert!(VehicleParams::from_slice(&[1.0; 3]).is_none());
        let mut bad = p.to_array();
        bad[8] = 0.0; // wheelbase
        assert!(VehicleParams::from_slice(&bad).is_none());
        bad[8] = f32::NAN;
        assert!(VehicleParams::from_slice(&bad).is_none());
        assert_eq!(VEHICLE_PARAM_NAMES.len(), p.to_array().len());
    }
}
