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

pub use crate::road::{race_motion, road_events, road_pairs, road_tick};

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
