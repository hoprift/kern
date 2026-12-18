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
    pub suspension: Option<crate::suspension::Suspension>,
    pub params: VehicleParams,
    pub state: VehicleState,
}

impl Vehicle {
    pub fn new(params: VehicleParams, yaw: f32) -> Self {
        Self {
            suspension: None,
            params,
            state: VehicleState {
                yaw,
                ..VehicleState::default()
            },
        }
    }

    pub fn rotation(&self) -> Quat {
        let yaw = Quat::from_rotation_y(self.state.yaw);
        self.suspension.map_or(yaw, |s| {
            yaw * Quat::from_rotation_x(-s.tilt.x) * Quat::from_rotation_z(s.tilt.y)
        })
    }

    pub fn reset(&mut self, yaw: f32) {
        self.state = VehicleState {
            yaw,
            ..Default::default()
        };
        if self.suspension.is_some() {
            self.suspension = Some(Default::default());
        }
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
    if let Some(chassis) = vehicle.suspension {
        let (traction, split) = chassis.steering();
        yaw_rate = yaw_rate * traction - split * input.move_axis.y * 0.35;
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
    // Surface grip limits tyre forces, not aerodynamic drag or rolling resistance.
    if coeff[0] >= 0.0 {
        let traction = coeff[0].min(1.0);
        accel *= traction;
        braking *= traction;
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

    let next = fwd * v_f + sd * v_s;
    if let Some(chassis) = &mut vehicle.suspension {
        let a = (next - *velocity) / dt;
        chassis.acceleration =
            Vec2::new(a.dot(fwd), a.dot(sd)).clamp(Vec2::splat(-15.), Vec2::splat(15.));
    }
    *velocity = next;
    s.forward_speed = v_f;
    s.lateral_speed = v_s;
    s.drifting = sliding;
}

/// Independent 120 Hz road-frame observer. Optional 48-slot variant includes nitro, flight and one contact.
/// Position is arc length and signed lane offset. No feedback from measured poses.
pub fn road_tick(packet: &mut [f64]) -> bool {
    integrate_road(packet, false)
}

/// Stop before course events. Racing samples its geometry and applies rewards once.
pub fn race_motion(packet: &mut [f64]) -> bool {
    packet.len() == 80 && integrate_road(packet, true)
}

fn integrate_road(packet: &mut [f64], motion_only: bool) -> bool {
    if !matches!(packet.len(), 36 | 48 | 80)
        || packet.iter().any(|a| !a.is_finite() || a.abs() > 1e8)
    {
        return false;
    }
    let mut extra = [0.; 12];
    let full = packet.len() == 80;
    let mut track = [0.; 32];
    if full {
        track.copy_from_slice(&packet[48..]);
        if track[0] <= 0.
            || !(0.0..=1.).contains(&track[1])
            || !(0.0..=1.).contains(&track[4])
            || !(0.0..=1.).contains(&track[12])
        {
            return false;
        }
    }
    if packet.len() >= 48 {
        extra.copy_from_slice(&packet[36..48]);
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
    let mut gear =
        if (!full || flying == 0.) && v == 0. && pedal > 0. && throttle == 0. && held == 0. {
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
    let burnout = full && !reverse && flying == 0. && v < 2. && hand > 0. && gas > 0.;
    let hand = hand > 0. && v > 13. && flying == 0.;
    let mut shift = (shift - DT).max(0.);
    let mut load = 0.;
    let mut loaded = false;
    if full {
        let over = v - track[0];
        track[1] = if braking >= 0.65 || reverse || flying > 0. {
            0.
        } else {
            smooth(over, 0., 3.).max(track[1] - DT * 0.72)
        };
        load = track[1].max(smooth(over, -4., 4.) * 0.55);
        loaded = load > 0.3 || track[5] > 0. && curve.abs() * v * v > grip * 0.86;
        track[3] = (track[3] - DT).max(0.);
        track[8] = (track[8] - DT).max(0.);
        track[12] = (track[12] - DT * 2.8).max(0.);
        track[20] = (track[20] - DT).max(0.);
    }
    let boost = turbo > 0.
        && gas > 0.
        && !burnout
        && !reverse
        && (!full || !loaded && flying == 0. && track[3] < 0.25);
    let manual = button > 0.
        && !burnout
        && fuel > 0.
        && !boost
        && track[3] < 0.25
        && !reverse
        && braking == 0.
        && flying == 0.;
    let thrust = if (gas == 0. && !manual) || track[3] >= 0.48 {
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
        -(brake * braking * mu.sqrt()).max(10. * load)
    } else {
        let power = thrust
            + if full && !manual && !boost && track[3] < 0.48 {
                4. * track[31].clamp(0., 1.) * gas
            } else {
                0.
            }
            + if manual {
                18.
            } else if boost {
                if track[30] > 0. { 15. } else { 11. }
            } else {
                0.
            };
        let pull = if manual {
            power
        } else {
            (1. - load) * power - 10. * load
        };
        pull - 9.81 * grade
            - if boost || manual {
                0.
            } else {
                (v - top).max(0.) * 2.7
            }
    };
    let loss = slip.abs()
        * if gas > 0. { 3.2 } else { 8. }
        * (0.88 + 0.12 * smooth(slip.abs(), 0.7, 0.95));
    let mut speed = if burnout {
        0.
    } else if full && reverse {
        (v + DT * dv).clamp(0., 12.)
    } else if flying > 0. {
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
    } else if !burnout && flying == 0. && gear < 5. && speed >= gears[gear as usize] {
        gear += 1.;
        shift = 0.17;
    } else if !burnout && flying == 0. && gear > 1. && speed < gears[gear as usize - 1] - 2.5 {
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
    // Braking loads the front axle more strongly than acceleration unloads it.
    let nose = 0.5 + (0.115 + 0.012 * transfer.max(0.)) * transfer;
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
    let normal = adhesion * (1. - 0.32 * track[12]);
    let front = circle(normal * nose, 0.61 * braking * brake + 0.38 * power);
    let rear = circle(normal * (1. - nose), 0.39 * braking * brake + 0.62 * power);
    let counter = steer * slip < -0.055;
    let into = full && drift * curve < -0.003 && slip.abs() > 0.2;
    let opposite = into && input * drift < -0.08;
    track[6] = if opposite { track[6] + DT } else { 0. };
    let trim = opposite && track[6] < if hand { 0.23 } else { 0.42 };
    let flick = full
        && steer * track[25] < -0.19
        && speed > 19.
        && lateral.abs() > 5.5
        && (drift == 0. || hand)
        && track[4] == 0.;
    let lift =
        full && track[26] > 0.65 && gas == 0. && braking == 0. && steer.abs() > 0.55 && speed > 24.;
    let punch = full
        && track[27] > 0.09
        && gas > 0.75
        && gas * steer.abs() * smooth((curve * speed * speed).abs() / adhesion, 0.52, 0.9) > 0.65;
    track[25] = damp(track[25], steer, 3.8);
    track[26] = gas;
    track[27] = if gas == 0. && braking == 0. {
        track[27] + DT
    } else {
        0.
    };
    let initiate = (hand || flick || lift || punch)
        && (!counter || hand || flick)
        && steer.abs() > 0.16
        && !reverse
        && !trim
        && (!full || flying == 0. && track[8] == 0. && (!into || input * steer > 0.));
    let mut drift = if initiate { steer.signum() } else { drift };
    let catching = counter && drift != steer.signum() && (!into || opposite);
    let kick = if catching && steer.abs() > 0.52 {
        0.
    } else {
        ((if !initiate {
            kick
        } else if hand {
            0.16
        } else if flick {
            0.24
        } else if lift {
            0.14
        } else {
            0.08
        }) - DT)
            .max(0.)
    };
    let target = if trim {
        drift * 0.38 * gas
    } else if kick > 0. {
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
        && (steer.abs() > 0.08 || into && input.abs() > 0.08)
        && (!catching || full && steer.abs() < 0.52)
    {
        drift
            * gas
            * (if catching {
                0.4
            } else {
                0.46 + 0.37 * steer.abs()
            })
            * drift_scale
    } else {
        drift = 0.;
        0.
    };
    let slip = damp(
        slip,
        if full && flying > 0. { slip } else { target },
        if trim || catching || target * slip < 0. {
            12.
        } else if kick > 0. {
            7.
        } else {
            (if track[2] > 0. { 2.45 } else { 4.7 }) / drift_scale
        },
    );
    if full {
        track[7] = damp(
            track[7],
            f64::from(slip.abs() > 0.92 && gas > 0.9 && !counter),
            if catching { 10. } else { 2.8 },
        );
    }
    let bias = slip * (0.63 + 0.08 * track[7]);
    let lock = damp(lock, bias, response * 0.55);
    let path = lateral.atan2(speed.max(12.));
    let axle = 1.35 * (sign * rate - curve * speed) / speed.max(12.);
    let turn = steer * (0.27 - 0.08 * smooth(speed, 10., 65.));
    let beta =
        sign * yaw - path - 0.14 * (if track[2] > 0. { 1.55 } else { 3.85 }) * lateral / adhesion;
    let f = front * ((beta - axle + turn - lock * 0.84) * 10.).tanh();
    let r = rear
        * ((beta + axle + turn * 0.62 - lock * 0.82) * 10.).tanh()
        * (1. - 0.68 * slip.abs() - 0.12 * track[7]);
    let k = response * if catching || trim { 1.45 } else { 1. };
    let rate = if full && flying > 0. {
        damp(rate, 0., 4.)
    } else {
        rate + DT
            * (sign * ((f - r) * 0.5 + (path * 0.88 + bias + steer * 0.078 - sign * yaw) * k * k)
                - 1.6 * k * rate)
    };
    let yaw = (yaw + DT * rate).clamp(-1.05, 1.05);
    let demand = curve * speed * speed;
    let mut force = (speed / 12.).min(1.) * (f + r + pull);
    if full {
        let bend = smooth(curve.abs(), 0.0015, 0.005);
        let sliding = slip
            .abs()
            .max(if hand && steer.abs() > 0.16 { 0.32 } else { 0. });
        let support = if reverse || flying > 0. || speed < 12. {
            0.
        } else {
            bend * smooth(sliding, 0.06, 0.32)
        };
        track[5] = if support > 0.5 {
            0.85
        } else {
            (track[5] - DT).max(0.)
        };
        let outward = curve.signum() * lateral;
        let exit = if outward > 0. && input * curve < 0. {
            bend * smooth(track[5], 0., 0.4)
        } else {
            0.
        };
        track[4] = support
            .max(exit)
            .max(track[4] - DT * if bend > 0. { 1.25 } else { 3. });
        let away = track[8] > 0. && input * track[9] < 0.;
        let blend = if reverse {
            0.
        } else {
            (track[4] * 0.9).max(if away { 0.94 } else { 0. })
        };
        let line = if trim {
            steer * 0.35
        } else {
            steer * 0.65 + input * 0.35
        };
        let correction = if line * curve < 0. {
            smooth(outward, 0., 4.)
        } else {
            0.
        };
        let command = if away {
            input * 18.
        } else {
            line * (8. + correction * 12.)
        };
        let traction = front + rear;
        let guided = (-demand).clamp(-traction * 1.17, traction * 1.17)
            + (command - lateral * 5.2).clamp(-traction, traction);
        force = if flying > 0. {
            0.
        } else {
            (speed / 12.).min(1.) * ((f + r) * (1. - blend) + guided * blend + pull)
        };
    }
    let mut lat = (lateral + DT * (demand + force)).clamp(-speed.min(32.), speed.min(32.));
    let excess = (demand.abs() - front - rear).max(0.);
    if !full || flying == 0. {
        speed = (speed
            - DT * (0.39 * excess
                + (0.9 * excess).min(11.) * (1. - track[4])
                + track[4] * (1.55 * excess).min(19.)))
        .max(0.);
    }
    let margin = (yaw.sin().abs() * 1.6).min((right - left) * 0.4);
    let next = x + lat * DT;
    let offset = next.clamp(left + margin, right - margin);
    let (mut yaw, mut rate, mut steer, mut slip, mut lock, mut kick) =
        (yaw, rate, steer, slip, lock, kick);
    if full && next != offset {
        let side = (next - offset).signum();
        let fresh = track[9] != side || track[8] == 0.;
        track[9] = side;
        track[8] = 0.24;
        if fresh {
            track[25] = 0.;
            track[6] = 0.;
            track[7] = 0.;
            // Racing settles the pre-chassis slip on first contact. The updated
            // lock, on the other hand, has already been committed by chassis().
            slip = packet[7] * 0.25;
            lock *= 0.25;
            kick = 0.;
            drift = 0.;
            if side * steer > 0. {
                steer *= 0.35;
            }
        }
        let normal = side * lat;
        if normal > 0. {
            let severity = smooth(normal, 1.5, 12.);
            if fresh {
                speed *= 1. - 0.65 * severity;
                if normal > 5. {
                    track[3] = track[3].max(0.29 + 0.55 * severity);
                }
            }
            lat = -side * speed.min(2.7).min(normal * (0.035 + 0.185 * severity));
            if side * rate > 0. {
                rate *= 0.35;
            }
            if fresh {
                rate -= side * severity * 0.85;
            }
            if side * yaw > 0. {
                yaw = damp(yaw, 0., 18. + severity * 8.);
            }
            let traction = front + rear;
            let pressure = (side * demand - traction).max(0.)
                + (side * steer).max(0.) * traction * 0.25 * smooth(speed, 10., 35.);
            speed =
                (speed - DT * (1.3 + 0.06 * speed + 0.1 * demand.abs() + 4. * pressure)).max(0.);
        }
    } else if next != offset {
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
            (turbo - if loaded && flying == 0. { 0. } else { DT }).max(0.)
        },
    ];
    if packet.len() >= 48 {
        if manual {
            extra[0] = (fuel - 29. * DT).max(0.);
        }
        if motion_only {
            // Output slots normally reserved for party impulses.
            extra[8] = force;
            extra[9] = f64::from(boost || manual);
            extra[10] = gas;
            extra[11] = braking;
            if !out
                .iter()
                .chain(&extra)
                .chain(&track)
                .all(|n| n.is_finite())
            {
                return false;
            }
            packet[..16].copy_from_slice(&out);
            packet[36..48].copy_from_slice(&extra);
            packet[48..].copy_from_slice(&track);
            return true;
        }
        let travel = distance - d;
        let crest = full && flying == 0. && speed > 52. && track[13] > 0. && travel >= track[13];
        let launch = (0.0..6.).contains(&lip) && travel > lip || crest;
        if crest {
            track[14] = 1.;
        }
        if flying > 0. || launch {
            extra[4] = if flying > 0. {
                vertical
            } else if crest {
                (speed - 52.) * 0.14
            } else {
                speed * 0.16
            } - gravity * DT;
            extra[3] = ((if flying > 0. || crest { height } else { 1.6 }) + extra[4] * DT).max(0.);
            extra[5] = f64::from(extra[3] > 0.);
        } else {
            extra[3] = 1.6 * (1. - (lip - travel) / 20.).clamp(0., 1.).powi(2);
        }
        if full {
            if extra[5] > 0. && track[14] == 0. {
                track[10] = damp(track[10], (braking - gas) * 0.17, 4.);
                track[11] = damp(track[11], steer * 0.36, 4.);
            }
            if flying > 0. && extra[5] == 0. {
                if track[14] == 0. {
                    if track[11].abs() < 0.11
                        && track[10].abs() < 0.09
                        && lat.abs() < 6.
                        && next == offset
                    {
                        extra[0] = (extra[0] + 16.).min(100.);
                        out[2] = speed.max(top.min(speed + 6.));
                        if out[15] <= 0.46 {
                            out[15] = 0.46;
                            track[30] = 0.;
                        }
                    } else {
                        track[12] =
                            (track[10].abs() * 4. + track[11].abs() * 2. + lat.abs() * 0.03)
                                .min(1.);
                        if track[11].abs() > 0.24 {
                            out[2] *= 0.92;
                            track[3] = 0.22;
                        }
                    }
                }
                track[10] = 0.;
                track[11] = 0.;
                track[14] = 0.;
            }
            if extra[5] == 0. {
                track[14] = 0.;
            }
            track[21] = f64::from(distance > track[15]);
            track[15] = distance.max(track[15]);
            if track[3] > 0. || next != offset {
                out[15] = 0.;
                track[24] = 1.;
                track[28] = 0.;
                track[29] = 0.;
            } else {
                let angle = (yaw - lat.atan2(out[2].max(12.))).abs();
                if extra[5] == 0. && slip.abs() > 0.24 && out[2] > 12. {
                    track[28] += DT * out[2] * slip.abs() * (2. + 6. * angle);
                    if (22.0..=39.).contains(&angle.to_degrees().round()) && gas > 0. {
                        track[29] += DT;
                    }
                } else if slip.abs() < 0.15 && track[28] > 0. && !(kick > 0. && drift != 0.) {
                    if track[28] >= 36. && out[2] > 10. && extra[5] == 0. {
                        let perfect = track[29] > 0.46 && track[28] >= 90.;
                        track[30] = f64::from(perfect);
                        out[15] = out[15].max(if perfect {
                            1.12
                        } else if track[28] >= 160. {
                            0.8
                        } else if track[28] >= 90. {
                            0.55
                        } else {
                            0.32
                        });
                        extra[0] =
                            (extra[0] + (6. + track[28].round() / 22.).round().min(32.)).min(100.);
                    }
                    track[28] = 0.;
                    track[29] = 0.;
                }
                if curve.abs() > 0.008 && out[2] > 20. && extra[5] == 0. {
                    track[22] += DT * out[2];
                    if (offset + curve.signum() * 4.2).abs() < 1.55 {
                        track[23] += DT * out[2];
                    }
                } else if curve.abs() < 0.005 || extra[5] > 0. {
                    if track[22] > 35. && track[24] == 0. {
                        let ideal = track[23] > track[22] * 0.36;
                        if ideal && gas > 0.65 && slip.abs() < 0.18 && out[15] <= 0.34 {
                            out[15] = 0.34;
                            track[30] = 0.;
                        }
                        extra[0] = (extra[0] + if ideal { 14. } else { 7. }).min(100.);
                    }
                    track[22..25].fill(0.);
                }
            }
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
    if full {
        packet[48..].copy_from_slice(&track);
    }
    if packet.len() >= 48 {
        packet[36..48].copy_from_slice(&extra);
    }
    true
}

/// Resolve track crossings at the predicted position, never at the measured pose.
pub fn road_events(p: &mut [f64]) -> bool {
    if p.len() != 80
        || p.iter().any(|v| !v.is_finite() || v.abs() > 1e8)
        || p[18] <= 0.
        || p[2] < 0.
    {
        return false;
    }
    if p[67] == 4. {
        p[2] *= 0.84;
    } else if p[67] == 5. {
        p[36] = (p[36] + 9.).min(100.);
    } else if p[67] == 3. {
        p[36] = (p[36] + 6.).min(100.);
    } else if p[67] > 0. {
        p[2] *= if p[67] == 2. { 0.74 } else { 0.68 };
        p[51] = 0.32;
    }
    // The railway barrier holds the car even while the impact timer runs.
    // The geometry adapter supplies the stop position instead of a pad.
    if p[66] == 2. {
        p[0] = p[64];
        p[2] = 0.;
    } else if p[69] > 0. {
        if p[64] > 0. {
            p[2] = p[2].max((p[2] + 8.).min(p[18]));
        }
        if p[64] < 0. {
            p[2] *= 0.71;
        }
    }
    if p[66] > 0. && p[68] == 0. {
        p[68] = 0.85;
        p[2] *= 0.61;
        p[51] = 0.42;
    }
    if p[65] > 0. {
        p[2] *= 0.72;
        p[51] = 0.3;
    }
    if p[51] > 0. {
        p[15] = 0.;
        p[72] = 1.;
        p[76] = 0.;
        p[77] = 0.;
    }
    p[64..68].fill(0.);
    true
}

/// Each row is a stable seat pair. Positive timers expire in seconds, zero
/// denotes separation, -1 denotes sustained overlap eligible for correction.
pub fn road_pairs(rows: &mut [f64], lap: f64, dt: f64) -> bool {
    if !lap.is_finite()
        || lap <= 10.
        || !(0.0..=1.).contains(&dt)
        || rows.len() > 120 * 19
        || !rows.len().is_multiple_of(19)
        || rows.iter().any(|v| !v.is_finite() || v.abs() > 1e8)
    {
        return false;
    }
    for p in rows.as_chunks_mut::<19>().0 {
        let [a, x, v, y, b, z, w, h, age, disabled, timer] = p[..11] else {
            unreachable!()
        };
        p[11..].fill(0.);
        let gap = (b + w * age - a + lap / 2.).rem_euclid(lap) - lap / 2.;
        let previous = gap + (v - w) * 0.06;
        let dx = x - z;
        let same = previous * gap >= 0.;
        if disabled != 0.
            || !(0.0..=0.25).contains(&age)
            || (y - h).abs() > 1.35
            || dx.abs() > 2.58
            || (same && gap.abs() > 4.5)
        {
            p[10] = 0.;
            continue;
        }
        let fresh = timer == 0.;
        if timer > dt + 1e-10 {
            p[10] = timer - dt;
            continue;
        }
        if dx.abs() >= 2.32 || (same && gap.abs() >= 4.2) {
            p[10] = if fresh { 0. } else { -1. };
            continue;
        }
        let closing = (v - w) * previous.signum();
        let rear = closing > 0. && previous.abs() > 3.25 && dx.abs() < 2.12;
        p[10] = if rear { 0.175 } else { 0.095 };
        p[11] = if rear {
            0.
        } else {
            (if dx < 0. { -0.5 } else { 0.5 }) * ((if fresh { 2.44 } else { 2.36 }) - dx.abs())
        };
        p[12] = if rear { -(v - w) * 0.56 } else { 0. };
        let back = (4.22 - gap * previous.signum()).clamp(0., 6.);
        if rear && previous.signum() * v > 0. {
            p[13] = back;
        }
        if rear && previous.signum() * w < 0. {
            p[14] = back;
        }
        p[15] = f64::from(rear && closing > 6.);
        p[16] = f64::from(fresh);
        p[17] = 1.;
        p[18] = f64::from(rear);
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
    fn low_traction_increases_stopping_distance() {
        let stop = |grip| {
            let mut v = Vehicle::new(VehicleParams::default(), 0.);
            let mut speed = Vec2::new(0., 15.);
            let mut distance = 0.;
            for _ in 0..1200 {
                step_on_surface(
                    &mut v,
                    &mut speed,
                    InputState::with_actions(Vec2::NEG_Y, 0),
                    DT,
                    [grip, 0.015],
                );
                distance += speed.y * DT;
                if speed.y <= 0.5 {
                    return distance;
                }
            }
            panic!("did not stop");
        };
        assert!(stop(0.1) > stop(0.62) && stop(0.62) > stop(1.0));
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
