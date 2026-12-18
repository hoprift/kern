//! Kinematic character controller: capsule, walk/run/crouch, jump with
//! coyote time and jump buffer, gravity, acceleration and air control,
//! ground check with snapping, step-up for stairs and small obstacles,
//! slope limit, wall sliding, spawn/respawn.
//!
//! Independent of camera, rendering and animation: it reads the engine's
//! `InputState` (`move_axis` in world space: x = +X, y = −Z, plus the
//! `ACTION_JUMP/RUN/CROUCH` bits) and writes the entity transform. A game
//! turns camera-relative input into world input before `set_input`.
//!
//! The entity position is the capsule's **bottom** (feet), so spawn
//! markers and animation roots line up without offsets. The capsule is
//! tested as a column of spheres against the static colliders and the
//! terrain (`StaticColliders::gather`); dynamic bodies are not obstacles.

use glam::{Quat, Vec2, Vec3};

use crate::collision::{Collider, Contact, StaticColliders};
use crate::input::InputState;

/// Tunable parameters; all in metres, seconds, m/s, m/s², degrees.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CharacterConfig {
    pub radius: f32,
    pub height: f32,
    pub crouch_height: f32,
    pub walk_speed: f32,
    pub run_speed: f32,
    pub crouch_speed: f32,
    /// Acceleration towards the input speed on the ground.
    pub ground_accel: f32,
    /// Deceleration without input on the ground.
    pub ground_decel: f32,
    /// Acceleration in the air (air control; 0 = none).
    pub air_accel: f32,
    pub jump_speed: f32,
    pub gravity: f32,
    /// Highest step that is climbed without jumping.
    pub step_height: f32,
    /// Steepest walkable slope.
    pub max_slope_deg: f32,
    /// Distance the character is pulled down to stay on slopes and stairs.
    pub ground_snap: f32,
    /// Turn rate of the facing towards the movement (1/s).
    pub turn_rate: f32,
    /// A jump is still allowed this long after leaving the ground.
    pub coyote_time: f32,
    /// A jump pressed this long before landing is executed on landing.
    pub jump_buffer: f32,
    /// Below this height the character respawns.
    pub kill_y: f32,
}

pub const CHARACTER_PARAM_NAMES: [&str; 18] = [
    "radius",
    "height",
    "crouch_height",
    "walk_speed",
    "run_speed",
    "crouch_speed",
    "ground_accel",
    "ground_decel",
    "air_accel",
    "jump_speed",
    "gravity",
    "step_height",
    "max_slope_deg",
    "ground_snap",
    "turn_rate",
    "coyote_time",
    "jump_buffer",
    "kill_y",
];

impl Default for CharacterConfig {
    fn default() -> Self {
        Self {
            radius: 0.35,
            height: 1.8,
            crouch_height: 1.1,
            walk_speed: 4.0,
            run_speed: 7.0,
            crouch_speed: 2.0,
            ground_accel: 40.0,
            ground_decel: 50.0,
            air_accel: 10.0,
            jump_speed: 6.0,
            gravity: 20.0,
            step_height: 0.35,
            max_slope_deg: 45.0,
            ground_snap: 0.3,
            turn_rate: 12.0,
            coyote_time: 0.1,
            jump_buffer: 0.12,
            kill_y: -50.0,
        }
    }
}

impl CharacterConfig {
    pub fn to_array(&self) -> [f32; 18] {
        [
            self.radius,
            self.height,
            self.crouch_height,
            self.walk_speed,
            self.run_speed,
            self.crouch_speed,
            self.ground_accel,
            self.ground_decel,
            self.air_accel,
            self.jump_speed,
            self.gravity,
            self.step_height,
            self.max_slope_deg,
            self.ground_snap,
            self.turn_rate,
            self.coyote_time,
            self.jump_buffer,
            self.kill_y,
        ]
    }

    /// Builds a config from the array layout of [`CHARACTER_PARAM_NAMES`];
    /// `None` if a value is invalid.
    pub fn from_array(v: &[f32]) -> Option<Self> {
        let v: [f32; 18] = v.try_into().ok()?;
        let c = Self {
            radius: v[0],
            height: v[1],
            crouch_height: v[2],
            walk_speed: v[3],
            run_speed: v[4],
            crouch_speed: v[5],
            ground_accel: v[6],
            ground_decel: v[7],
            air_accel: v[8],
            jump_speed: v[9],
            gravity: v[10],
            step_height: v[11],
            max_slope_deg: v[12],
            ground_snap: v[13],
            turn_rate: v[14],
            coyote_time: v[15],
            jump_buffer: v[16],
            kill_y: v[17],
        };
        c.is_valid().then_some(c)
    }

    pub fn is_valid(&self) -> bool {
        let a = self.to_array();
        a.iter().all(|v| v.is_finite())
            && self.radius > 0.0
            && self.height >= 2.0 * self.radius
            && self.crouch_height >= 2.0 * self.radius
            && self.crouch_height <= self.height
            && a[3..11].iter().all(|&v| v >= 0.0)
            && self.step_height >= 0.0
            && self.step_height < self.height
            && (0.0..90.0).contains(&self.max_slope_deg)
            && self.ground_snap >= 0.0
            && self.turn_rate >= 0.0
            && self.coyote_time >= 0.0
            && self.jump_buffer >= 0.0
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Traversal {
    duck: bool,
    crouch: f32,
    buffer: f32,
    slide: f32,
    cooldown: f32,
    reach: f32,
    base: f32,
    climb: f32,
    origin: Vec3,
    target: Vec3,
}

impl Traversal {
    fn sliding_velocity(
        &mut self,
        mut v: Vec2,
        dir: Vec2,
        grounded: bool,
        dt: f32,
    ) -> Option<Vec2> {
        let speed = v.length();
        if self.buffer > 0. && grounded {
            self.buffer = 0.;
            if self.cooldown == 0. && speed > 6. {
                self.slide = 0.78;
                self.cooldown = 1.1;
                v *= 1.28_f32.min(11. / speed);
            }
        }
        self.buffer = (self.buffer - dt).max(0.);
        if !self.duck || !grounded || speed < 3.2 {
            self.slide = 0.;
        }
        if self.slide <= 0. {
            return None;
        }
        self.slide = (self.slide - dt).max(0.);
        let angle = if dir == Vec2::ZERO {
            0.
        } else {
            v.perp_dot(dir).atan2(v.dot(dir)).clamp(-2.1 * dt, 2.1 * dt)
        };
        Some(Vec2::from_angle(angle).rotate(v) * (1. - 9. * dt / v.length()).max(0.))
    }
}

/// Runtime state (part of the state hash).
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct CharacterState {
    pub velocity: Vec3,
    pub grounded: bool,
    pub ground_normal: Vec3,
    pub crouching: bool,
    /// Facing around +Y (local +Z faces the movement).
    pub yaw: f32,
    /// Seconds since the character was last grounded.
    pub air_time: f32,
    /// Remaining buffered jump time.
    pub jump_buffer: f32,
    pub jump_held: bool,
    /// Previous directional substep lost velocity against a wall.
    pub wall_contact: bool,
    pub traversal: Traversal,
    /// Last tick: climbed a step / jumped / landed (for animation).
    pub stepped: bool,
    pub jumped: bool,
    pub landed: bool,
    /// Where `respawn` and the kill plane put the character.
    pub spawn: Vec3,
    pub spawn_yaw: f32,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Character {
    pub config: CharacterConfig,
    pub state: CharacterState,
}

impl Character {
    pub fn new(config: CharacterConfig, spawn: Vec3, yaw: f32) -> Self {
        Self {
            config,
            state: CharacterState {
                spawn,
                spawn_yaw: yaw,
                yaw,
                ground_normal: Vec3::Y,
                ..Default::default()
            },
        }
    }

    pub fn current_height(&self) -> f32 {
        if self.state.traversal.crouch > 0. {
            return self.config.height
                - (self.config.height - self.config.crouch_height) * self.state.traversal.crouch;
        }
        if self.state.crouching {
            self.config.crouch_height
        } else {
            self.config.height
        }
    }

    pub fn rotation(&self) -> Quat {
        Quat::from_rotation_y(self.state.yaw)
    }

    /// Puts the character back to its spawn point at rest.
    pub fn respawn(&mut self, position: &mut Vec3) {
        let (spawn, yaw) = (self.state.spawn, self.state.spawn_yaw);
        self.state = CharacterState {
            spawn,
            spawn_yaw: yaw,
            yaw,
            ground_normal: Vec3::Y,
            ..Default::default()
        };
        *position = spawn;
    }

    pub(crate) fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        let s = &self.state;
        h.write_u64(0xC4A2);
        h.write_f32s(&self.config.to_array());
        h.write_f32s(&s.velocity.to_array());
        h.write_f32s(&s.ground_normal.to_array());
        h.write_f32s(&[
            s.yaw,
            s.air_time,
            s.jump_buffer,
            s.spawn.x,
            s.spawn.y,
            s.spawn.z,
            s.spawn_yaw,
        ]);
        let flags = u64::from(s.grounded)
            | u64::from(s.crouching) << 1
            | u64::from(s.jump_held) << 2
            | u64::from(s.stepped) << 3
            | u64::from(s.jumped) << 4
            | u64::from(s.landed) << 5
            | u64::from(s.wall_contact) << 6;
        h.write_u64(flags);
        let m = s.traversal;
        if m != Traversal::default() {
            h.write_u64(0x5041524b + u64::from(m.duck));
            h.write_f32s(&[
                m.crouch, m.buffer, m.slide, m.cooldown, m.reach, m.base, m.climb,
            ]);
            h.write_f32s(&m.origin.to_array());
            h.write_f32s(&m.target.to_array());
        }
    }
}

/// Reusable buffers for the controller.
#[derive(Debug, Default, Clone)]
pub(crate) struct ControllerScratch {
    candidates: Vec<u32>,
    contacts: Vec<Contact>,
}

struct World<'a> {
    statics: &'a StaticColliders,
    scratch: &'a mut ControllerScratch,
    radius: f32,
    cos_slope: f32,
}

impl World<'_> {
    // Only solid, level, axis-aligned covers are eligible. Require a supported
    // base, a clear vertical lift and a clear capsule corridor over the lip.
    fn ledge(&mut self, feet: Vec3, dir: Vec2, base: f32, cfg: CharacterConfig) -> Option<Vec3> {
        let dir = Vec3::new(dir.x, 0., dir.y).try_normalize()?;
        let statics = self.statics;
        for item in statics.iter() {
            if !matches!(item.shape, crate::StaticShape::Box { yaw: 0., .. }) {
                continue;
            }
            let lo = item.bounds.min;
            let hi = item.bounds.max;
            let rise = hi.y - base;
            if !(0.58..=1.72).contains(&rise)
                || hi.y <= feet.y + 0.08
                || hi.x - lo.x < 0.6
                || hi.z - lo.z < 0.6
            {
                continue;
            }
            let near = feet + dir * 0.23;
            let delta = near - near.clamp(lo, hi);
            if delta.x * delta.x + delta.z * delta.z >= cfg.radius * cfg.radius {
                continue;
            }
            if lo.y > base + cfg.step_height
                && !statics.iter().any(|other| {
                    let b = other.bounds;
                    b.min.y <= base + cfg.step_height
                        && (b.max.y - lo.y).abs() < 0.02
                        && b.min.x < hi.x
                        && b.max.x > lo.x
                        && b.min.z < hi.z
                        && b.max.z > lo.z
                })
            {
                continue;
            }
            let proposed = feet + dir * 0.84;
            // Rounded bounds of an exactly 60 cm wide box can invert the inset.
            if lo.x + 0.3 > hi.x - 0.3 || lo.z + 0.3 > hi.z - 0.3 {
                continue;
            }
            let target = Vec3::new(
                proposed.x.clamp(lo.x + 0.3, hi.x - 0.3),
                hi.y,
                proposed.z.clamp(lo.z + 0.3, hi.z - 0.3),
            );
            let top = Vec3::new(feet.x, hi.y, feet.z);
            let travel = target - top;
            if travel.length() > 1.05
                || travel.dot(dir) < travel.length() * 0.86
                || !self.is_clear(feet, hi.y - feet.y + cfg.height, 0.)
            {
                continue;
            }
            if (0..=8).all(|i| self.is_clear(top.lerp(target, i as f32 / 8.), cfg.height, 0.)) {
                return Some(target);
            }
        }
        None
    }
    /// Sphere centres of a capsule with its bottom at `feet`.
    fn spheres(&self, feet: Vec3, height: f32) -> impl Iterator<Item = Vec3> + use<> {
        let r = self.radius;
        let span = (height - 2.0 * r).max(0.0);
        let n = (span / r).ceil() as u32 + 1;
        (0..n).map(move |k| {
            let t = if n == 1 {
                0.0
            } else {
                k as f32 / (n - 1) as f32
            };
            feet + Vec3::Y * (r + span * t)
        })
    }

    /// Deepest contact of the capsule (depth ≥ −margin), if any.
    fn deepest(&mut self, feet: Vec3, height: f32, margin: f32, from: f32) -> Option<Contact> {
        let collider = Collider::sphere(self.radius);
        let mut best: Option<Contact> = None;
        for c in self.spheres(feet, height) {
            if c.y - feet.y < from {
                continue;
            }
            self.statics.gather(
                &collider,
                c,
                margin,
                &mut self.scratch.candidates,
                &mut self.scratch.contacts,
            );
            for hit in &self.scratch.contacts {
                if best.is_none_or(|b| hit.depth > b.depth) {
                    best = Some(*hit);
                }
            }
        }
        best
    }

    fn is_clear(&mut self, feet: Vec3, height: f32, from: f32) -> bool {
        self.deepest(feet, height, 0.0, from)
            .is_none_or(|c| c.depth <= 1e-4)
    }

    /// Pushes the capsule out of the statics. Walkable ground pushes
    /// straight up (no sliding down slopes), steep surfaces push
    /// horizontally (act as walls), ceilings push along their normal.
    /// Removes the velocity into each surface. Returns (ground, ceiling).
    fn depenetrate(
        &mut self,
        feet: &mut Vec3,
        height: f32,
        velocity: &mut Vec3,
    ) -> (Option<Vec3>, bool) {
        let (mut ground, mut ceiling) = (None, false);
        for _ in 0..8 {
            let Some(hit) = self
                .deepest(*feet, height, 0.0, 0.0)
                .filter(|c| c.depth > 1e-5)
            else {
                break;
            };
            let n = hit.normal;
            if n.y >= self.cos_slope {
                feet.y += hit.depth / n.y;
                velocity.y = velocity.y.max(0.0);
                ground = Some(n);
            } else if n.y >= -0.3 {
                let h = Vec3::new(n.x, 0.0, n.z).try_normalize().unwrap_or(Vec3::X);
                *feet += h * (hit.depth / h.dot(n).max(0.2));
                let into = velocity.dot(h);
                if into < 0.0 {
                    *velocity -= h * into;
                }
            } else {
                *feet += n * hit.depth;
                velocity.y = velocity.y.min(0.0);
                ceiling = true;
            }
        }
        (ground, ceiling)
    }

    /// Moves by `delta` in sub-steps of at most half a radius.
    fn slide(
        &mut self,
        feet: &mut Vec3,
        height: f32,
        delta: Vec3,
        velocity: &mut Vec3,
    ) -> (Option<Vec3>, bool) {
        let steps = ((delta.length() / (0.5 * self.radius)).ceil() as u32).clamp(1, 32);
        let (mut ground, mut ceiling) = (None, false);
        let mut remaining = delta;
        for k in 0..steps {
            let part = remaining / (steps - k) as f32;
            let before = *feet;
            *feet += part;
            let (g, c) = self.depenetrate(feet, height, velocity);
            ground = g.or(ground);
            ceiling |= c;
            // Whatever a wall took away is not tried again (wall sliding).
            let moved = *feet - before;
            let lost = part - moved;
            remaining -= part;
            if lost.length_squared() > 1e-10 {
                let n = lost.normalize();
                let along = remaining.dot(n);
                if along > 0.0 {
                    remaining -= n * along;
                }
            }
        }
        (ground, ceiling)
    }

    // The arena uses the same flat footprint for ledge support and landings.
    fn arena_move(
        &self,
        feet: &mut Vec3,
        velocity: &mut Vec3,
        height: f32,
        gravity: f32,
        dt: f32,
        step: f32,
    ) -> bool {
        let r = self.radius;
        let mut p = Vec2::new(feet.x, feet.z);
        let mut v = Vec2::new(velocity.x, velocity.z);
        p += v * dt;
        let separation =
            |p: Vec2, lo: Vec3, hi: Vec3| p - p.clamp(Vec2::new(lo.x, lo.z), Vec2::new(hi.x, hi.z));
        let overlaps =
            |b: crate::collision::Aabb| separation(p, b.min, b.max).length_squared() < r * r - 1e-6;
        if step > 0. {
            let mut top = feet.y;
            for item in self.statics.iter() {
                let b = item.bounds;
                if b.max.y > top && b.max.y <= feet.y + step + 1e-6 && overlaps(b) {
                    top = b.max.y;
                }
            }
            if top > feet.y
                && self.statics.iter().all(|item| {
                    let b = item.bounds;
                    b.max.y <= top + 1e-6 || b.min.y >= top + height - 1e-6 || !overlaps(b)
                })
            {
                feet.y = top;
            }
        }
        for _ in 0..4 {
            let mut changed = false;
            for item in self.statics.iter() {
                let b = item.bounds;
                if b.max.y <= feet.y + 1e-6 || b.min.y >= feet.y + height - 1e-6 {
                    continue;
                }
                let delta = separation(p, b.min, b.max);
                if delta.length_squared() >= r * r - 1e-6 {
                    continue;
                }
                let Some(normal) = delta.try_normalize() else {
                    continue;
                };
                p += normal * (r - delta.length());
                v -= normal * v.dot(normal).min(0.);
                changed = true;
            }
            if !changed {
                break;
            }
        }
        feet.x = p.x;
        feet.z = p.y;
        velocity.x = v.x;
        velocity.z = v.y;
        let mut floor = f32::NEG_INFINITY;
        let mut ceiling = f32::INFINITY;
        for item in self.statics.iter() {
            let b = item.bounds;
            if separation(p, b.min, b.max).length_squared() >= r * r - 1e-6 {
                continue;
            }
            if b.max.y <= feet.y + 1e-6 {
                floor = floor.max(b.max.y);
            }
            if b.min.y >= feet.y + height - 1e-6 {
                ceiling = ceiling.min(b.min.y);
            }
        }
        feet.y += (velocity.y + 0.5 * gravity * dt) * dt;
        if feet.y + height > ceiling {
            feet.y = ceiling - height;
            velocity.y = 0.;
        }
        if feet.y <= floor + step + 1e-6 && velocity.y <= 0. {
            feet.y = floor;
            velocity.y = 0.;
            return true;
        }
        false
    }

    /// Walkable ground within `distance` below the feet: (gap, normal).
    fn probe_ground(&mut self, feet: Vec3, distance: f32) -> Option<(f32, Vec3)> {
        let collider = Collider::sphere(self.radius);
        let centre = feet + Vec3::Y * self.radius;
        self.statics.gather(
            &collider,
            centre,
            distance,
            &mut self.scratch.candidates,
            &mut self.scratch.contacts,
        );
        let mut best: Option<(f32, Vec3)> = None;
        for c in &self.scratch.contacts {
            if c.normal.y < self.cos_slope {
                continue;
            }
            // Vertical distance to that surface plane.
            let gap = (-c.depth).max(0.0) / c.normal.y;
            if gap <= distance && best.is_none_or(|(g, _)| gap < g) {
                best = Some((gap, c.normal));
            }
        }
        best
    }
}

// Separate longitudinal acceleration and lateral grip. Retain momentum in flight.
fn directional_velocity(
    v: Vec2,
    target: Vec2,
    cfg: CharacterConfig,
    grounded: bool,
    dt: f32,
) -> Vec2 {
    let approach = |value: f32, goal: f32, rate: f32| {
        let error = goal - value;
        if error.abs() < 0.04 {
            goal
        } else {
            value + (error * -(-45.0 * dt).exp_m1()).clamp(-rate * dt, rate * dt)
        }
    };
    let speed = v.length();
    let Some(axis) = target.try_normalize() else {
        return if grounded && speed > 0.0 {
            v * (approach(speed, 0.0, cfg.ground_decel) / speed)
        } else {
            v
        };
    };
    let along = v.dot(axis);
    let goal = target.length();
    let limit = speed.max(goal);
    let (rate, grip) = if grounded {
        let rate = if along < 0.0 {
            125.0
        } else if along > goal {
            68.0
        } else {
            60.0
        };
        (
            rate * cfg.ground_accel / 60.0,
            94.0 * cfg.ground_accel / 60.0,
        )
    } else {
        (
            if along < 0.0 { 42.0 / 34.0 } else { 1.0 } * cfg.air_accel,
            19.0 / 34.0 * cfg.air_accel,
        )
    };
    let side = axis.perp();
    let forward = approach(along, if grounded { goal } else { limit }, rate);
    (axis * forward + side * approach(v.dot(side), 0.0, grip)).clamp_length_max(limit)
}

pub(crate) fn step_character(
    ch: &mut Character,
    feet: &mut Vec3,
    input: InputState,
    statics: &StaticColliders,
    scratch: &mut ControllerScratch,
    dt: f32,
) -> (bool, bool) {
    let directional = input.has(InputState::ACTION_DIRECTIONAL);
    if directional
        && !ch.state.grounded
        && ch.state.air_time == 0.0
        && ch.state.velocity == Vec3::ZERO
    {
        let mut world = World {
            statics,
            scratch,
            radius: ch.config.radius,
            cos_slope: ch.config.max_slope_deg.to_radians().cos(),
        };
        ch.state.grounded = world.probe_ground(*feet, 0.001).is_some();
    }
    let steps = if directional {
        ((dt * 120.0).round() as u32).clamp(1, 16)
    } else {
        1
    };
    let mut contact = false;
    let (mut jumped, mut landed, mut stepped) = (false, false, false);
    for _ in 0..steps {
        let (hit, respawn) =
            character_substep(ch, feet, input, statics, scratch, dt / steps as f32);
        contact |= hit;
        if respawn {
            return (contact, true);
        }
        jumped |= ch.state.jumped;
        landed |= ch.state.landed;
        stepped |= ch.state.stepped;
    }
    ch.state.jumped = jumped;
    ch.state.landed = landed;
    ch.state.stepped = stepped;
    (contact, false)
}

fn character_substep(
    ch: &mut Character,
    feet: &mut Vec3,
    input: InputState,
    statics: &StaticColliders,
    scratch: &mut ControllerScratch,
    dt: f32,
) -> (bool, bool) {
    let mut cfg = ch.config;
    if statics.slopes
        && ch.state.grounded
        && let Some((_, n, grip)) = statics.support(*feet, 0.15)
    {
        cfg.ground_accel *= grip;
        cfg.ground_decel *= grip;
        let downhill = Vec3::NEG_Y + n * n.y;
        ch.state.velocity += Vec3::new(downhill.x, 0., downhill.z) * cfg.gravity * dt;
    }
    let mut world = World {
        statics,
        scratch,
        radius: cfg.radius,
        cos_slope: cfg.max_slope_deg.to_radians().cos(),
    };
    let st = &mut ch.state;
    let was_grounded = st.grounded;
    st.stepped = false;
    st.jumped = false;
    st.landed = false;

    let parkour =
        input.has(InputState::ACTION_PARKOUR) && input.has(InputState::ACTION_DIRECTIONAL);
    let dir = Vec2::new(input.move_axis.x, -input.move_axis.y).clamp_length_max(1.0);
    let jump = input.has(InputState::ACTION_JUMP);
    let duck = input.has(InputState::ACTION_CROUCH);
    let silent = parkour && input.has(InputState::ACTION_SILENT);
    let m = &mut st.traversal;
    if parkour {
        m.cooldown = (m.cooldown - dt).max(0.);
        if silent || !duck {
            m.buffer = 0.;
            m.slide = 0.;
        } else if !m.duck {
            m.buffer = 0.12;
        }
        m.duck = duck;
        if jump && !st.jump_held && (was_grounded || st.air_time <= cfg.coyote_time) {
            m.reach = 0.35;
            m.base = feet.y;
        }
        if !jump || duck || m.crouch > 0. || !input.has(InputState::ACTION_FORWARD) {
            m.reach = 0.;
        }
        if m.reach > 0. && m.climb == 0. {
            m.reach = (m.reach - dt).max(0.);
            if let Some(target) = world.ledge(*feet, dir, m.base, cfg) {
                m.origin = *feet;
                m.target = target;
                m.reach = 0.;
                m.slide = 0.;
                m.buffer = 0.;
                m.climb = f32::EPSILON;
            }
        }
        if m.climb > 0. {
            let smooth = |x: f32| {
                let v = x.clamp(0., 1.);
                v * v * (3. - 2. * v)
            };
            m.climb += dt / (0.21 + 0.145 * (m.target.y - m.origin.y));
            *feet = m.origin.lerp(m.target, smooth((m.climb - 0.58) / 0.42));
            feet.y = m.origin.y + (m.target.y - m.origin.y) * smooth(m.climb / 0.58);
            st.velocity = Vec3::ZERO;
            st.jump_held = jump;
            st.jump_buffer = 0.;
            st.wall_contact = false;
            st.grounded = m.climb >= 1.;
            st.air_time = if st.grounded { 0. } else { st.air_time + dt };
            if st.grounded {
                *feet = m.target;
                m.climb = 0.;
                st.landed = true;
                st.ground_normal = Vec3::Y;
            }
            return (false, false);
        }
    } else {
        *m = Traversal::default();
    }

    // Crouch: standing up needs headroom.
    if parkour {
        let next = (m.crouch + if duck { 10. * dt } else { -7. * dt }).clamp(0., 1.);
        if duck
            || m.crouch == 0.
            || world.is_clear(
                *feet,
                cfg.height - next * (cfg.height - cfg.crouch_height),
                0.,
            )
        {
            m.crouch = next;
        }
        st.crouching = duck || m.crouch > 0.25;
    } else if duck {
        st.crouching = true;
    } else if st.crouching && world.is_clear(*feet, cfg.height, cfg.crouch_height - cfg.radius) {
        st.crouching = false;
    }
    let height = if parkour {
        cfg.height - m.crouch * (cfg.height - cfg.crouch_height)
    } else if st.crouching {
        cfg.crouch_height
    } else {
        cfg.height
    };

    // Horizontal velocity towards the input (world space, y = −Z).
    let speed = if st.crouching {
        cfg.crouch_speed
    } else if silent {
        2.8
    } else if input.has(InputState::ACTION_RUN) {
        cfg.run_speed
    } else {
        cfg.walk_speed
    };
    let sprint = input.has(InputState::ACTION_RUN) && !st.crouching && !silent;
    let aim = if parkour && !sprint {
        (input.actions >> 16) as f32 / 65535.
    } else {
        0.
    };
    let heading = if parkour && (st.crouching || silent) {
        dir.normalize_or_zero()
    } else {
        dir
    };
    let target = heading * (speed * (1. - 0.4 * aim));
    let mut hv = Vec2::new(st.velocity.x, st.velocity.z);
    let rate = if !was_grounded {
        cfg.air_accel
    } else if dir.length_squared() > 1e-6 {
        cfg.ground_accel
    } else {
        cfg.ground_decel
    };
    let directional = input.has(InputState::ACTION_DIRECTIONAL);
    // Take-off already uses air acceleration in the arena.
    let takeoff = parkour && !st.crouching && ((jump && !st.jump_held) || st.jump_buffer > 0.);
    let traction = was_grounded && !takeoff;
    if parkour && let Some(sliding) = m.sliding_velocity(hv, dir, traction, dt) {
        hv = sliding;
    } else if directional && st.wall_contact && target.length_squared() > 0.0 {
        // The wall already cancelled the normal component. Avoid applying
        // turning grip a second time to the remaining tangent.
        let rate = if traction {
            cfg.ground_accel * (76.0 / 60.0)
        } else {
            cfg.air_accel
        };
        hv += (target - hv).clamp_length_max(rate * dt);
    } else if directional {
        hv = directional_velocity(hv, target, cfg, traction, dt);
    } else {
        hv += (target - hv).clamp_length_max(rate * dt);
    }

    // Jump: edge-triggered, buffered, with coyote time.
    if jump && !st.jump_held {
        st.jump_buffer = cfg.jump_buffer.max(dt);
    }
    let released = st.jump_held && !jump;
    st.jump_held = jump;
    let mut vy = if was_grounded { 0.0 } else { st.velocity.y };
    if released && input.has(InputState::ACTION_VARIABLE_JUMP) {
        vy = vy.min(cfg.jump_speed * 0.48);
    }
    if st.jump_buffer > 0.0
        && (was_grounded || st.air_time <= cfg.coyote_time)
        && !st.crouching
        && vy <= 0.0
    {
        vy = cfg.jump_speed;
        st.jump_buffer = 0.0;
        st.jumped = true;
        st.air_time = cfg.coyote_time + 1.0; // no second coyote jump
    }
    st.jump_buffer = (st.jump_buffer - dt).max(0.0);
    if !was_grounded || st.jumped {
        vy -= cfg.gravity * dt;
    }

    // Horizontal move, with a step-up attempt when blocked on the ground.
    let mut velocity = Vec3::new(hv.x, vy, hv.y);
    let start = *feet;
    let delta = Vec3::new(hv.x, 0.0, hv.y) * dt;
    let arena = parkour
        && world
            .statics
            .iter()
            .all(|s| matches!(s.shape, crate::StaticShape::Box { yaw: 0., .. }));
    let mut ground = if arena {
        if was_grounded && !st.jumped {
            velocity.y -= cfg.gravity * dt;
        }
        world
            .arena_move(
                feet,
                &mut velocity,
                height,
                cfg.gravity,
                dt,
                if was_grounded && !st.jumped {
                    cfg.step_height
                } else {
                    0.
                },
            )
            .then_some(Vec3::Y)
    } else {
        world.slide(feet, height, delta, &mut velocity).0
    };
    let progress =
        |p: Vec3| Vec2::new(p.x - start.x, p.z - start.z).dot(Vec2::new(delta.x, delta.z));
    let wanted = delta.length_squared();
    if arena && was_grounded && !st.jumped && feet.y > start.y + 1e-6 {
        st.stepped = true;
    }
    if !arena
        && was_grounded
        && !st.jumped
        && wanted > 1e-8
        && progress(*feet) < 0.9 * wanted
        && cfg.step_height > 0.0
    {
        let raised = start + Vec3::Y * cfg.step_height;
        if world.is_clear(raised, height, 0.0) {
            let mut p = raised;
            let mut v = Vec3::new(hv.x, 0.0, hv.y);
            world.slide(&mut p, height, delta, &mut v);
            if let Some((gap, n)) = world.probe_ground(p, cfg.step_height + cfg.ground_snap) {
                p.y -= gap;
                if progress(p) > progress(*feet) + 1e-5 && world.is_clear(p, height, 0.0) {
                    *feet = p;
                    velocity.x = v.x;
                    velocity.z = v.z;
                    ground = Some(n);
                    st.stepped = true;
                }
            }
        }
    }

    st.wall_contact = directional
        && !st.stepped
        && (Vec2::new(velocity.x, velocity.z) - hv).length_squared() > 1e-10;

    // Vertical move.
    let mut vertical = velocity.y;
    if directional && (!was_grounded || st.jumped) && velocity.y == vy {
        vertical += 0.5 * cfg.gravity * dt;
    }
    if !arena {
        let (g, _) = world.slide(feet, height, Vec3::Y * vertical * dt, &mut velocity);
        ground = g.or(ground);
    }

    // Ground check and snapping (not while moving up).
    let mut grounded = arena && ground.is_some();
    if !arena && velocity.y <= 0.0 {
        let reach = if was_grounded && !st.jumped {
            cfg.ground_snap
        } else {
            0.02
        };
        if let Some((gap, n)) = world.probe_ground(*feet, reach) {
            feet.y -= gap;
            grounded = true;
            ground = Some(n);
        } else if ground.is_some() {
            grounded = true;
        }
    }
    if grounded {
        velocity.y = 0.0;
        st.landed = !was_grounded;
        st.air_time = 0.0;
        st.ground_normal = ground.unwrap_or(Vec3::Y);
    } else {
        st.air_time += dt;
        st.ground_normal = Vec3::Y;
    }
    st.grounded = grounded;
    st.velocity = velocity;

    // Facing follows the horizontal movement.
    let flat = Vec2::new(velocity.x, velocity.z);
    if flat.length_squared() > 0.01 && dir.length_squared() > 1e-6 {
        let target = flat.x.atan2(flat.y);
        let mut d = (target - st.yaw) % std::f32::consts::TAU;
        if d > std::f32::consts::PI {
            d -= std::f32::consts::TAU;
        } else if d < -std::f32::consts::PI {
            d += std::f32::consts::TAU;
        }
        st.yaw += d * (cfg.turn_rate * dt).min(1.0);
    }

    let contact = st.landed || (wanted > 1e-8 && progress(*feet) < 0.9 * wanted);
    let respawn = feet.y < cfg.kill_y;
    if respawn {
        ch.respawn(feet);
    }
    (contact, respawn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collision::{Heightfield, StaticShape};
    use crate::{Engine, EngineConfig, EntityId};

    fn floor(e: &mut Engine) {
        e.add_static(StaticShape::Box {
            center: Vec3::new(0.0, -0.5, 0.0),
            half: Vec3::new(50.0, 0.5, 50.0),
            yaw: 0.0,
        });
    }

    fn world() -> Engine {
        let mut e = Engine::new(EngineConfig::default());
        floor(&mut e);
        e
    }

    fn spawn(e: &mut Engine, p: Vec3) -> EntityId {
        e.spawn_character(p, 0.0, CharacterConfig::default())
            .unwrap()
    }

    fn feet(e: &Engine, id: EntityId) -> Vec3 {
        e.world().get(id).unwrap().transform.position
    }

    fn state(e: &Engine, id: EntityId) -> CharacterState {
        e.world().get(id).unwrap().character.unwrap().state
    }

    /// Runs `ticks` with the input; move_axis y=1 is −Z ("forward").
    fn run(e: &mut Engine, axis: Vec2, actions: u32, ticks: u32) {
        e.set_input(InputState::with_actions(axis, actions));
        for _ in 0..ticks {
            e.step();
        }
    }

    #[test]
    fn arena_keeps_support_until_the_footprint_leaves_the_edge() {
        let flags = InputState::ACTION_PARKOUR | InputState::ACTION_DIRECTIONAL;
        let mut e = world();
        e.add_static(StaticShape::Box {
            center: Vec3::new(0., 0.6, 1.),
            half: Vec3::new(2., 0.6, 1.),
            yaw: 0.,
        });
        let id = spawn(&mut e, Vec3::new(0., 1.2, 0.2));
        let radius = CharacterConfig::default().radius;
        let mut samples = 0;
        for _ in 0..60 {
            run(&mut e, Vec2::Y, flags, 1);
            let p = feet(&e, id);
            if p.z < -radius {
                assert!(!state(&e, id).grounded && p.y < 1.2);
                assert!(samples > 1);
                return;
            }
            if p.z < 0. {
                assert!(state(&e, id).grounded && (p.y - 1.2).abs() < 1e-5);
                samples += 1;
            }
        }
        panic!("edge not reached")
    }

    #[test]
    fn mantle_requires_supported_clear_cover_and_forward_jump() {
        let flags =
            InputState::ACTION_PARKOUR | InputState::ACTION_DIRECTIONAL | InputState::ACTION_JUMP;
        for variant in [
            "clear", "roof", "floating", "thin", "high", "sideways", "stacked",
        ] {
            let mut e = world();
            let id = spawn(&mut e, Vec3::ZERO);
            let mut block = |bottom: f32, top: f32, depth: f32| {
                e.add_static(StaticShape::Box {
                    center: Vec3::new(0., (top + bottom) / 2., -0.4 - depth / 2.),
                    half: Vec3::new(1., (top - bottom) / 2., depth / 2.),
                    yaw: 0.,
                });
            };
            match variant {
                "floating" => block(0.7, 1.3, 1.),
                "thin" => block(0., 1.3, 0.2),
                "high" => block(0., 2., 1.),
                "stacked" => {
                    block(0., 0.75, 1.);
                    block(0.75, 1.3, 1.);
                }
                _ => block(0., 1.3, 1.),
            }
            if variant == "roof" {
                block(2.2, 2.4, 1.);
            }
            run(
                &mut e,
                Vec2::Y,
                flags
                    | if variant == "sideways" {
                        0
                    } else {
                        InputState::ACTION_FORWARD
                    },
                1,
            );
            let climbs = matches!(variant, "clear" | "stacked");
            assert_eq!(state(&e, id).traversal.climb > 0., climbs, "{variant}");
            if climbs {
                run(
                    &mut e,
                    Vec2::ZERO,
                    InputState::ACTION_PARKOUR | InputState::ACTION_DIRECTIONAL,
                    30,
                );
                assert!(state(&e, id).grounded && (feet(&e, id).y - 1.3).abs() < 0.001);
            }
        }
    }

    #[test]
    fn slide_has_speed_gate_release_and_cooldown() {
        let mut e = world();
        let id = spawn(&mut e, Vec3::ZERO);
        let base = InputState::ACTION_PARKOUR | InputState::ACTION_DIRECTIONAL;
        let crouch = base | InputState::ACTION_CROUCH;
        run(&mut e, Vec2::Y, crouch, 2);
        assert_eq!(state(&e, id).traversal.slide, 0.);
        run(&mut e, Vec2::Y, base | InputState::ACTION_RUN, 30);
        let v = state(&e, id).velocity.length();
        run(&mut e, Vec2::Y, crouch, 1);
        assert!(state(&e, id).traversal.slide > 0. && state(&e, id).velocity.length() > v);
        run(&mut e, Vec2::Y, base | InputState::ACTION_RUN, 1);
        run(&mut e, Vec2::Y, crouch, 1);
        assert_eq!(state(&e, id).traversal.slide, 0.);
        assert!(state(&e, id).traversal.cooldown > 0.);
    }

    #[test]
    fn directional_corner_slide_and_release() {
        let mut e = world();
        for (center, half) in [
            (Vec3::new(2., 1., 0.), Vec3::new(0.5, 1., 8.)),
            (Vec3::new(0., 1., -5.), Vec3::new(8., 1., 0.5)),
        ] {
            e.add_static(StaticShape::Box {
                center,
                half,
                yaw: 0.,
            });
        }
        let id = spawn(&mut e, Vec3::ZERO);
        let mode = InputState::ACTION_DIRECTIONAL;
        run(&mut e, Vec2::ONE, mode, 60);
        assert!(state(&e, id).wall_contact);
        assert!(state(&e, id).velocity.z < -2.0);
        run(&mut e, Vec2::ONE, mode, 120);
        let p = feet(&e, id);
        assert!((p.x - 1.15).abs() < 0.001 && (p.z + 4.15).abs() < 0.001);
        run(&mut e, -Vec2::ONE, mode, 30);
        assert!(!state(&e, id).wall_contact);
        assert!(feet(&e, id).x < p.x - 1.0 && feet(&e, id).z > p.z + 1.0);
    }

    #[test]
    fn jump_release_only_cuts_variable_jumps() {
        let rise = |variable, held| {
            let mut e = world();
            let id = spawn(&mut e, Vec3::ZERO);
            let mode = InputState::ACTION_DIRECTIONAL
                | if variable {
                    InputState::ACTION_VARIABLE_JUMP
                } else {
                    0
                };
            run(&mut e, Vec2::ZERO, mode | InputState::ACTION_JUMP, 2);
            run(
                &mut e,
                Vec2::ZERO,
                mode | if held { InputState::ACTION_JUMP } else { 0 },
                6,
            );
            e.world().get(id).unwrap().transform.position.y
        };
        assert!(rise(true, false) < rise(true, true));
        assert_eq!(rise(false, false), rise(false, true));
    }

    #[test]
    fn directional_turn_brake_and_jump() {
        let mut e = world();
        let id = spawn(&mut e, Vec3::ZERO);
        let mode = InputState::ACTION_DIRECTIONAL;
        run(&mut e, Vec2::Y, mode, 20);
        run(&mut e, -Vec2::Y, mode, 4);
        assert!(state(&e, id).velocity.z > 0.0);
        run(&mut e, Vec2::ZERO, mode, 20);
        assert_eq!(state(&e, id).velocity, Vec3::ZERO);
        run(&mut e, Vec2::ZERO, mode | InputState::ACTION_JUMP, 1);
        assert!(state(&e, id).jumped);
        run(&mut e, Vec2::ZERO, mode, 17);
        assert!((feet(&e, id).y - 0.9).abs() < 0.001);
    }

    #[test]
    fn lands_walks_runs_and_decelerates() {
        let mut e = world();
        let id = spawn(&mut e, Vec3::new(0.0, 2.0, 0.0));
        run(&mut e, Vec2::ZERO, 0, 60);
        let s = state(&e, id);
        assert!(s.grounded);
        assert!(feet(&e, id).y.abs() < 1e-3, "{}", feet(&e, id).y);
        run(&mut e, Vec2::Y, 0, 60);
        let v = state(&e, id).velocity;
        assert!((v.z + 4.0).abs() < 1e-3 && v.x.abs() < 1e-4, "walk {v}");
        run(&mut e, Vec2::Y, InputState::ACTION_RUN, 60);
        assert!((state(&e, id).velocity.z + 7.0).abs() < 1e-3);
        // Deceleration 50 m/s²: 7 m/s stops in 0.14 s.
        run(&mut e, Vec2::ZERO, 0, 9);
        assert!(state(&e, id).velocity.length() < 1e-4);
        // Accel 40 m/s²: after 3 ticks 2 m/s, not the full speed.
        run(&mut e, Vec2::X, 0, 3);
        assert!((state(&e, id).velocity.x - 2.0).abs() < 1e-3);
        assert!(feet(&e, id).y.abs() < 1e-3);
    }

    #[test]
    fn jump_height_buffer_and_coyote_time() {
        let mut e = world();
        let id = spawn(&mut e, Vec3::ZERO);
        run(&mut e, Vec2::ZERO, 0, 5);
        e.set_input(InputState::with_actions(
            Vec2::ZERO,
            InputState::ACTION_JUMP,
        ));
        let mut apex: f32 = 0.0;
        for _ in 0..90 {
            e.step();
            apex = apex.max(feet(&e, id).y);
        }
        // v²/2g = 36/40 = 0.9 m (explicit Euler: a bit lower).
        assert!((apex - 0.9).abs() < 0.06, "apex {apex}");
        // Holding jump does not re-jump.
        assert!(state(&e, id).grounded && feet(&e, id).y.abs() < 1e-3);

        // Coyote: walk off a ledge, jump 3 ticks later still works.
        let mut e = Engine::new(EngineConfig::default());
        e.add_static(StaticShape::Box {
            center: Vec3::new(0.0, -0.5, 0.0),
            half: Vec3::new(2.0, 0.5, 2.0),
            yaw: 0.0,
        });
        let id = spawn(&mut e, Vec3::new(0.0, 0.0, 1.5));
        run(&mut e, Vec2::ZERO, 0, 3);
        e.set_input(InputState::new(Vec2::new(0.0, -1.0)));
        let mut t = 0;
        while state(&e, id).grounded {
            e.step();
            t += 1;
            assert!(t < 120);
        }
        run(&mut e, Vec2::new(0.0, -1.0), 0, 3);
        run(&mut e, Vec2::new(0.0, -1.0), InputState::ACTION_JUMP, 1);
        assert!(state(&e, id).jumped && state(&e, id).velocity.y > 5.0);
        // A second press in the air does nothing.
        run(&mut e, Vec2::ZERO, 0, 2);
        run(&mut e, Vec2::ZERO, InputState::ACTION_JUMP, 1);
        assert!(!state(&e, id).jumped);
    }

    fn stairs(e: &mut Engine, rise: f32, steps: u32) {
        for k in 0..steps {
            let top = rise * (k + 1) as f32;
            e.add_static(StaticShape::Box {
                center: Vec3::new(0.0, top / 2.0, -3.0 - 0.5 * k as f32 - 5.0),
                half: Vec3::new(2.0, top / 2.0, 5.0),
                yaw: 0.0,
            });
        }
    }

    #[test]
    fn climbs_stairs_but_not_high_walls() {
        let mut e = world();
        stairs(&mut e, 0.2, 6);
        let id = spawn(&mut e, Vec3::ZERO);
        run(&mut e, Vec2::Y, 0, 150);
        let p = feet(&e, id);
        assert!((p.y - 1.2).abs() < 1e-3 && p.z < -6.0, "top {p}");
        assert!(state(&e, id).grounded);

        let mut e = world();
        stairs(&mut e, 0.5, 1);
        let id = spawn(&mut e, Vec3::ZERO);
        run(&mut e, Vec2::Y, 0, 120);
        let p = feet(&e, id);
        assert!(p.y.abs() < 1e-3, "climbed a 0.5 m wall: {p}");
        assert!((p.z - (-3.0 + 0.35)).abs() < 0.01, "{p}");
    }

    fn ramp(e: &mut Engine, deg: f32) {
        let a = deg.to_radians();
        // Ramp rising towards −Z, starting at z = −2 on the floor.
        let len = 20.0;
        let rotation = StaticShape::forma_rotation(0.0, a);
        let along = rotation * Vec3::new(0.0, 0.0, -1.0);
        let up = rotation * Vec3::Y;
        let center = Vec3::new(0.0, 0.0, -2.0) + along * (len / 2.0) - up * 0.25;
        e.add_static(StaticShape::OrientedBox {
            center,
            half: Vec3::new(3.0, 0.25, len / 2.0),
            rotation,
        });
    }

    #[test]
    fn slope_limit_and_snapping() {
        let mut e = world();
        ramp(&mut e, 30.0);
        let id = spawn(&mut e, Vec3::ZERO);
        let mut lost = 0;
        e.set_input(InputState::new(Vec2::Y));
        for _ in 0..180 {
            e.step();
            lost += u32::from(!state(&e, id).grounded);
        }
        assert!(feet(&e, id).y > 3.0, "30° walkable {}", feet(&e, id));
        assert_eq!(lost, 0, "lost ground contact on the ramp");
        // Down again: snapping keeps it grounded.
        e.set_input(InputState::new(-Vec2::Y));
        for _ in 0..120 {
            e.step();
            lost += u32::from(!state(&e, id).grounded);
        }
        assert_eq!(lost, 0, "lost ground walking down");
        // Standing still on the slope: no sliding.
        run(&mut e, Vec2::Y, 0, 40);
        let p = feet(&e, id);
        // Braking from 4 m/s at 50 m/s² still goes ~0.16 m up the slope.
        run(&mut e, Vec2::ZERO, 0, 120);
        assert!(
            feet(&e, id).y >= p.y && feet(&e, id).distance(p) < 0.2,
            "slid {} → {}",
            p,
            feet(&e, id)
        );
        let p = feet(&e, id);
        run(&mut e, Vec2::ZERO, 0, 120);
        assert!(feet(&e, id).distance(p) < 1e-4);

        let mut e = world();
        ramp(&mut e, 60.0);
        let id = spawn(&mut e, Vec3::ZERO);
        run(&mut e, Vec2::Y, 0, 180);
        assert!(feet(&e, id).y < 0.6, "60° climbed {}", feet(&e, id));
    }

    #[test]
    fn wall_sliding_keeps_tangential_speed() {
        let mut e = world();
        e.add_static(StaticShape::Box {
            center: Vec3::new(0.0, 1.5, -2.0),
            half: Vec3::new(20.0, 1.5, 0.5),
            yaw: 0.0,
        });
        let id = spawn(&mut e, Vec3::ZERO);
        run(&mut e, Vec2::new(1.0, 1.0), 0, 120);
        let p = feet(&e, id);
        assert!((p.z - (-1.5 + 0.35)).abs() < 0.01, "{p}");
        // Slides along +X with the tangential part (4/√2 ≈ 2.83 m/s).
        let v = state(&e, id).velocity;
        assert!(
            (v.x - 4.0 / 2f32.sqrt()).abs() < 0.05 && v.z.abs() < 1e-3,
            "{v}"
        );
    }

    #[test]
    fn crouch_needs_headroom_to_stand() {
        let mut e = world();
        // Ceiling at 1.4 m over z < −3.
        e.add_static(StaticShape::Box {
            center: Vec3::new(0.0, 1.9, -8.0),
            half: Vec3::new(3.0, 0.5, 5.0),
            yaw: 0.0,
        });
        let id = spawn(&mut e, Vec3::ZERO);
        run(&mut e, Vec2::Y, 0, 60);
        assert!(
            feet(&e, id).z > -3.0 + 0.3,
            "walked under a low ceiling standing"
        );
        run(&mut e, Vec2::Y, InputState::ACTION_CROUCH, 120);
        let p = feet(&e, id);
        assert!(p.z < -5.0 && state(&e, id).crouching, "{p}");
        // Release crouch under the ceiling: stays crouched.
        run(&mut e, Vec2::ZERO, 0, 10);
        assert!(state(&e, id).crouching);
        // Jump is blocked while crouching.
        run(&mut e, Vec2::ZERO, InputState::ACTION_JUMP, 2);
        assert!(feet(&e, id).y.abs() < 1e-3);
        run(&mut e, -Vec2::Y, 0, 180);
        assert!(!state(&e, id).crouching, "did not stand up outside");
    }

    #[test]
    fn respawn_kill_plane_and_terrain() {
        let mut e = Engine::new(EngineConfig::default());
        let id = spawn(&mut e, Vec3::new(1.0, 5.0, 2.0));
        run(&mut e, Vec2::X, 0, 300);
        // Fell below −50 → back at the spawn point, at rest.
        assert!(feet(&e, id).y > -50.0);
        assert!(e.respawn_character(id));
        assert_eq!(feet(&e, id), Vec3::new(1.0, 5.0, 2.0));
        assert_eq!(state(&e, id).velocity, Vec3::ZERO);

        // Terrain: a sine heightfield; the feet follow the surface.
        let mut e = Engine::new(EngineConfig::default());
        let (nx, nz, cell) = (65, 65, 1.0);
        let heights: Vec<f32> = (0..nx * nz)
            .map(|k| ((k % nx) as f32 * 0.2).sin() * 1.5 + ((k / nx) as f32 * 0.15).cos())
            .collect();
        let hf = Heightfield::new(nx, nz, cell, Vec2::new(-32.0, -32.0), heights, None).unwrap();
        e.set_terrain(Some(hf));
        let id = spawn(&mut e, Vec3::new(-20.0, 5.0, 10.0));
        run(&mut e, Vec2::ZERO, 0, 90);
        e.set_input(InputState::new(Vec2::new(1.0, 0.3)));
        let mut worst: f32 = 0.0;
        for _ in 0..400 {
            e.step();
            let p = feet(&e, id);
            let g = e.height_at(p.x, p.z).unwrap();
            if state(&e, id).grounded {
                worst = worst.max(p.y - g);
            }
            assert!(p.y > g - 0.05, "under terrain at {p}");
        }
        assert!(feet(&e, id).x > -5.0, "{}", feet(&e, id));
        // On a sphere-swept surface the feet hover at most a few cm above
        // the triangle under the centre (convex kinks).
        assert!(worst < 0.1, "hovering {worst}");
    }

    #[test]
    fn deterministic_and_config_validation() {
        let make = || {
            let mut e = world();
            stairs(&mut e, 0.2, 4);
            ramp(&mut e, 25.0);
            let id = spawn(&mut e, Vec3::new(1.0, 0.0, 0.0));
            for t in 0..600u32 {
                let a = (t as f32 * 0.05).sin();
                let actions = if t % 97 == 0 {
                    InputState::ACTION_JUMP
                } else {
                    0
                } | if t % 200 > 150 {
                    InputState::ACTION_CROUCH
                } else {
                    0
                };
                e.set_input(InputState::with_actions(Vec2::new(a, 1.0), actions));
                e.step();
            }
            (e.state_hash(), feet(&e, id))
        };
        assert_eq!(make(), make());
        let mut c = CharacterConfig::default();
        assert_eq!(CharacterConfig::from_array(&c.to_array()), Some(c));
        c.crouch_height = 2.5;
        assert!(!c.is_valid());
        assert!(CharacterConfig::from_array(&[1.0; 3]).is_none());
        let mut e = world();
        assert!(e.spawn_character(Vec3::ZERO, 0.0, c).is_none());
    }
}

pub(crate) fn correct_against_map(
    e: &mut crate::Entity,
    statics: &StaticColliders,
    scratch: &mut ControllerScratch,
) {
    let c = e.character.as_mut().unwrap();
    let mut world = World {
        statics,
        scratch,
        radius: c.config.radius,
        cos_slope: c.config.max_slope_deg.to_radians().cos(),
    };
    world.depenetrate(
        &mut e.transform.position,
        c.current_height(),
        &mut c.state.velocity,
    );
    e.velocity.linear = c.state.velocity;
}

pub(crate) fn separate(
    entities: &mut [crate::Entity],
    skip: Option<crate::EntityId>,
    statics: &StaticColliders,
    scratch: &mut ControllerScratch,
) -> u32 {
    let mut hits = 0;
    for i in 0..entities.len() {
        let (left, right) = entities.split_at_mut(i);
        let a = &mut right[0];
        let Some(ca) = a.character else { continue };
        if Some(a.id()) == skip {
            continue;
        }
        for b in left {
            let Some(cb) = b.character else { continue };
            if Some(b.id()) == skip {
                continue;
            }
            let p = a.transform.position;
            let q = b.transform.position;
            if p.y >= q.y + cb.current_height() || q.y >= p.y + ca.current_height() {
                continue;
            }
            let d = (p - q) * Vec3::new(1., 0., 1.);
            let min = ca.config.radius + cb.config.radius;
            if d.length_squared() >= min * min {
                continue;
            }
            hits += 1;
            let n = d.try_normalize().unwrap_or(Vec3::X);
            let depth = min - d.length();
            let mut shift = |e: &mut crate::Entity, dir: Vec3, amount: f32| {
                let c = e.character.as_mut().unwrap();
                let mut w = World {
                    statics,
                    scratch,
                    radius: c.config.radius,
                    cos_slope: c.config.max_slope_deg.to_radians().cos(),
                };
                let pos = e.transform.position + dir * amount;
                if !w.is_clear(pos, c.current_height(), 0.) {
                    return false;
                }
                e.transform.position = pos;
                c.state.velocity -= dir * c.state.velocity.dot(dir).min(0.);
                e.velocity.linear = c.state.velocity;
                true
            };
            let moved = shift(a, n, depth * 0.5);
            if !shift(b, -n, if moved { depth * 0.5 } else { depth }) && moved {
                shift(a, n, depth * 0.5);
            }
        }
    }
    hits
}
#[test]
fn separate_coincident_characters() {
    let mut e = crate::Engine::new(Default::default());
    for _ in 0..2 {
        e.spawn_character(Vec3::ZERO, 0., Default::default());
    }
    e.step();
    let mut it = e.world().iter();
    assert!(
        it.next()
            .unwrap()
            .transform
            .position
            .distance(it.next().unwrap().transform.position)
            > 0.5
    );
}
