mod game;
mod grip;
mod queries;
pub use game::{EnemySpec, GameRule, Weapon};
mod rotation;
use glam::{Quat, Vec2, Vec3};
pub use queries::{QueryGrid, QueryStats};

use crate::collision::{
    ColliderId, Heightfield, Response, ShapeError, StaticColliders, StaticShape,
};
use crate::components::{Transform, Velocity};
use crate::entity::{Entity, EntityId};
use crate::hash::Fnv1a;
use crate::input::InputState;
use crate::physics::{BodyKind, CollisionEvent, PhysicsConfig, PhysicsState, ccd_substeps};
use crate::replay::{Divergence, PlaybackStatus, Replay};
use crate::vehicle::{Vehicle, VehicleParams, step_on_surface};
use crate::world::World;

/// Static engine settings, fixed at construction.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EngineConfig {
    /// Length of one simulation tick in seconds (default 1/60 s = 60 Hz).
    pub fixed_dt: f64,
    /// Upper bound of ticks per [`Engine::update`] call. Prevents the
    /// "spiral of death" when a frame took very long; the backlog is dropped.
    pub max_steps_per_update: u32,
    /// Frame times above this value (seconds) are clamped, e.g. after the
    /// browser tab was in the background.
    pub max_frame_dt: f64,
    /// If set, entities are kept inside the square `[-h, h]` on X and Z.
    /// Entities with velocity bounce off the border; players are stopped.
    pub arena_half_extent: Option<f32>,
}

impl Default for EngineConfig {
    fn default() -> Self {
        Self {
            fixed_dt: 1.0 / 60.0,
            max_steps_per_update: 8,
            max_frame_dt: 0.25,
            arena_half_extent: None,
        }
    }
}

/// The simulation: world, input, fixed-timestep clock.
#[derive(Debug, Clone)]
pub struct Engine {
    config: EngineConfig,
    pub(crate) explore: Option<crate::explore::Explore>,
    route: Vec<Vec2>,
    world: World,
    input: InputState,
    grip: Option<grip::Grip>,
    accumulator: f64,
    tick: u64,
    recording: Option<Replay>,
    playback: Option<Playback>,
    ground: Option<crate::surface::Ground>,
    shuttle: Option<(ColliderId, f32)>,
    statics: StaticColliders,
    last_contacts: u32,
    round: Option<crate::round::Roster>,
    game: Option<game::Game>,
    pub signals: crate::signals::Signals,
    /// Reused broad-phase candidate buffer.
    scratch: Vec<u32>,
    controller_scratch: crate::controller::ControllerScratch,
    physics_config: PhysicsConfig,
    physics: PhysicsState,
    pub(crate) fractures: crate::fracture::Fractures,
    pub(crate) senses: crate::perception::Senses,
    pub(crate) patrol: Option<crate::patrol::Patrol>,
    sleep: bool,
}

#[derive(Debug, Clone)]
struct Playback {
    replay: Replay,
    cursor: usize,
    next_checkpoint: usize,
    checked: usize,
    divergence: Option<Divergence>,
}

/// Why a playback could not start.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlaybackError {
    InvalidRound,
    /// The current state is not the state the replay was recorded from.
    InitialStateMismatch {
        expected: u64,
        actual: u64,
    },
}

impl std::fmt::Display for PlaybackError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::InvalidRound => write!(f, "round checkpoints or tick rate do not match"),
            Self::InitialStateMismatch { expected, actual } => write!(
                f,
                "scene does not match the replay start state (expected {expected:016x}, got {actual:016x})"
            ),
        }
    }
}

impl std::error::Error for PlaybackError {}

/// How fast a player turns towards its movement direction (1/s).
const PLAYER_TURN_RATE: f32 = 12.0;

impl Engine {
    pub fn new(config: EngineConfig) -> Self {
        assert!(
            config.fixed_dt.is_finite() && config.fixed_dt > 0.0,
            "fixed_dt must be positive"
        );
        assert!(
            config.max_steps_per_update > 0,
            "max_steps_per_update must be > 0"
        );
        Self {
            config,
            explore: None,
            route: Vec::new(),
            world: World::new(),
            input: InputState::default(),
            grip: None,
            accumulator: 0.0,
            tick: 0,
            recording: None,
            playback: None,
            ground: None,
            shuttle: None,
            statics: StaticColliders::default(),
            last_contacts: 0,
            round: None,
            game: None,
            signals: Default::default(),
            scratch: Vec::new(),
            controller_scratch: Default::default(),
            physics_config: PhysicsConfig::default(),
            physics: PhysicsState::default(),
            fractures: Default::default(),
            senses: Default::default(),
            patrol: None,
            sleep: false,
        }
    }

    // --- Static collision ----------------------------------------------------

    /// Adds a static obstacle. `None` for invalid shapes.
    pub fn add_static(&mut self, shape: StaticShape) -> Option<ColliderId> {
        self.wake_all();
        self.ground = None;
        self.statics.add(shape)
    }

    /// Like [`Self::add_static`] but tells why a shape was rejected.
    pub fn try_add_static(&mut self, shape: StaticShape) -> Result<ColliderId, ShapeError> {
        self.wake_all();
        self.ground = None;
        self.statics.try_add(shape)
    }

    /// Sets or removes the terrain. Vehicles then ride on its surface
    /// ([`VEHICLE_RIDE_HEIGHT`] above it); other colliders collide with it.
    pub fn set_terrain(&mut self, terrain: Option<Heightfield>) {
        self.wake_all();
        self.ground = None;
        self.statics.set_terrain(terrain);
    }

    /// Terrain height at (x, z), `None` without terrain or outside it.
    pub fn height_at(&self, x: f32, z: f32) -> Option<f32> {
        self.statics
            .terrain()
            .filter(|t| t.inside(x, z))
            .map(|t| t.height_at(x, z))
    }

    /// Terrain surface normal at (x, z).
    pub fn normal_at(&self, x: f32, z: f32) -> Option<Vec3> {
        self.statics
            .terrain()
            .filter(|t| t.inside(x, z))
            .map(|t| t.normal_at(x, z))
    }

    pub fn physics_config(&self) -> &PhysicsConfig {
        &self.physics_config
    }

    /// Changes gravity, iterations etc. Part of the state hash once bodies exist.
    pub fn set_physics_config(&mut self, config: PhysicsConfig) {
        self.wake_all();
        self.physics_config = config;
    }

    fn wake_all(&mut self) {
        if self.sleep {
            for e in self.world.iter_mut() {
                e.idle = 0;
            }
        }
    }

    pub fn set_motion_options(&mut self, slopes: bool, sleep: bool) {
        self.wake_all();
        self.statics.slopes = slopes;
        self.sleep = sleep;
    }
    pub fn sleeping_count(&self) -> usize {
        self.world
            .iter()
            .filter(|e| e.idle >= 30 && e.velocity == Velocity::default())
            .count()
    }

    pub fn add_joint(&mut self, j: crate::physics::joints::Joint) -> Option<u32> {
        let id = self.physics.joints.add(&self.world, j)?;
        self.wake_all();
        Some(id)
    }
    pub fn remove_joint(&mut self, id: u32) -> bool {
        let removed = self.physics.joints.remove(id);
        if removed {
            self.wake_all();
        }
        removed
    }
    pub fn joints(&self) -> impl ExactSizeIterator<Item = &crate::physics::joints::JointState> {
        self.physics.joints.states()
    }

    pub fn trace_contacts(&mut self, on: bool) {
        self.physics.samples = on.then(Vec::new);
    }
    pub fn contact_samples(&self) -> &[crate::physics::ContactSample] {
        self.physics.samples.as_deref().unwrap_or_default()
    }

    /// Body events of the last tick (begin/end, trigger enter/exit).
    pub fn collision_events(&self) -> &[CollisionEvent] {
        self.physics.events()
    }

    /// Body pairs tested in the narrow phase during the last tick.
    pub fn pair_candidates(&self) -> u32 {
        self.physics.candidates
    }

    /// Adds an impulse (N·s) to a dynamic body. Returns `false` otherwise.
    pub fn apply_impulse(&mut self, id: EntityId, impulse: Vec3) -> bool {
        if !impulse.is_finite() {
            return false;
        }
        let Some(e) = self.world.get_mut(id) else {
            return false;
        };
        Self::push_body(e, impulse)
    }

    fn push_body(e: &mut Entity, impulse: Vec3) -> bool {
        let Some(inv) = e.body.map(|b| b.inv_mass()).filter(|&m| m > 0.0) else {
            return false;
        };
        let next = e.velocity.linear + impulse * inv;
        if !next.is_finite() {
            return false;
        }
        e.record_hit(impulse.length());
        e.velocity.linear = next;
        e.idle = 0;
        if let Some(ch) = e.character.as_mut() {
            ch.state.velocity = next;
        }
        true
    }

    /// Instantaneous radial impulse in N·s, falling linearly to zero at radius.
    /// Uses body centres, without occlusion. Planar colliders only move horizontally.
    pub fn radial_impulse(&mut self, origin: Vec3, radius: f32, strength: f32) -> u32 {
        if !origin.is_finite()
            || !radius.is_finite()
            || radius <= 0.0
            || !strength.is_finite()
            || strength <= 0.0
        {
            return 0;
        }
        let mut count = 0;
        for e in self.world.iter_mut() {
            if e.body
                .is_none_or(|b| b.trigger || b.kind != BodyKind::Dynamic)
            {
                continue;
            }
            let offset = e.transform.position - origin;
            let distance = offset.length();
            if distance >= radius {
                continue;
            }
            let mut direction = offset.normalize_or(Vec3::Y);
            if e.collider.is_some_and(|c| c.planar) {
                direction.y = 0.0;
            }
            let impulse = direction * (strength * (1.0 - distance / radius));
            if impulse != Vec3::ZERO && Self::push_body(e, impulse) {
                count += 1;
            }
        }
        count
    }

    /// World-space impulse at a world-space point. Controllers own their heading.
    pub fn apply_impulse_at(&mut self, id: EntityId, impulse: Vec3, point: Vec3) -> bool {
        let Some(e) = self.world.get_mut(id) else {
            return false;
        };
        let (Some(body), Some(collider)) = (e.body, e.collider) else {
            return false;
        };
        let inv = body.inv_mass();
        if inv <= 0. || !point.is_finite() || !impulse.is_finite() {
            return false;
        }
        let linear = e.velocity.linear + impulse * inv;
        let spin = (point - e.transform.position).cross(impulse);
        let angular = e.velocity.angular
            + if e.character.is_some() || e.vehicle.is_some() || collider.planar {
                Vec3::ZERO
            } else {
                if let Some(b) = &e.compound {
                    let q = e.transform.rotation;
                    q * (b.inverse * (q.conjugate() * spin)) * inv
                } else {
                    match collider.shape {
                        crate::Shape::Sphere { radius } => spin * (2.5 * inv / (radius * radius)),
                        crate::Shape::Aabb { half } | crate::Shape::Obb { half, .. } => {
                            let q = if matches!(collider.shape, crate::Shape::Obb { .. }) {
                                e.transform.rotation
                            } else {
                                Quat::IDENTITY
                            };
                            let squared = half * half;
                            let moments = Vec3::new(
                                squared.y + squared.z,
                                squared.x + squared.z,
                                squared.x + squared.y,
                            );
                            q * ((q.conjugate() * spin) * (3. * inv) / moments)
                        }
                    }
                }
            };
        if !linear.is_finite() || !angular.is_finite() {
            return false;
        }
        e.record_hit(impulse.length());
        e.velocity.linear = linear;
        e.idle = 0;
        e.velocity.angular = angular;
        if let Some(ch) = e.character.as_mut() {
            ch.state.velocity = linear;
        }
        true
    }

    /// Apply a constant force for exactly one fixed interval.
    pub fn apply_force_at(&mut self, id: EntityId, force: Vec3, point: Vec3) -> bool {
        self.apply_impulse_at(id, force * self.config.fixed_dt as f32, point)
    }

    /// One local platform step before simulation. Limit displacement to avoid
    /// tunnelling. Stop the platform if carrying a rider would crush them.
    pub fn move_platform(&mut self, id: ColliderId, delta: Vec3) -> bool {
        if self.playback.is_some()
            || self.recording.is_some()
            || self.shuttle.is_some_and(|(key, _)| key == id)
        {
            return false;
        }
        self.translate_platform(id, delta)
    }

    /// Course shuttle: six metres along -Z and back in six seconds.
    pub fn set_shuttle(&mut self, id: ColliderId) -> bool {
        if self.tick != 0
            || self.playback.is_some()
            || self.recording.is_some()
            || self.ground.is_some()
        {
            return false;
        }
        let Some(item) = self.statics.iter().find(|c| c.id == id) else {
            return false;
        };
        let StaticShape::Box {
            center, yaw: 0., ..
        } = item.shape
        else {
            return false;
        };
        self.shuttle = Some((id, center.z));
        true
    }

    pub fn shuttle_z(&self) -> Option<f32> {
        let (id, _) = self.shuttle?;
        self.statics
            .iter()
            .find(|s| s.id == id)
            .map(|s| (s.bounds.min.z + s.bounds.max.z) * 0.5)
    }

    fn advance_shuttle(&mut self) {
        let Some((id, start)) = self.shuttle else {
            return;
        };
        let phase = (((self.tick + 1) as f64 * self.config.fixed_dt) % 6.) as f32;
        let target = start - 2. * (3. - (phase - 3.).abs());
        if let Some(z) = self.shuttle_z() {
            let dz = (target - z).clamp(-0.125, 0.125);
            self.translate_platform(id, Vec3::Z * dz);
        }
    }

    /// Centre and normal of walkable support near a rendered foot.
    pub fn foot_support(&self, p: Vec3) -> Option<(Vec3, Vec3)> {
        let (point, normal, _) = self.statics.support(p, 0.38)?;
        Some((point, normal))
    }

    fn translate_platform(&mut self, id: ColliderId, delta: Vec3) -> bool {
        if self.ground.is_some() || !delta.is_finite() || delta.length() > 0.125 {
            return false;
        }
        let Some(platform) = self.statics.iter().find(|s| s.id == id) else {
            return false;
        };
        let b = platform.bounds;
        let rider = |e: &Entity| {
            let p = e.transform.position;
            e.character.as_ref().is_some_and(|c| {
                c.state.grounded
                    && (p.y - b.max.y).abs() < 0.002
                    && p.x >= b.min.x
                    && p.x <= b.max.x
                    && p.z >= b.min.z
                    && p.z <= b.max.z
            })
        };
        for e in self.world.iter().filter(|e| rider(e)) {
            let c = e.character.as_ref().unwrap();
            let p = e.transform.position + delta;
            let h = if c.state.crouching {
                c.config.crouch_height
            } else {
                c.config.height
            };
            if self.statics.iter().any(|other| {
                let a = other.bounds;
                let x = p.x - p.x.clamp(a.min.x, a.max.x);
                let z = p.z - p.z.clamp(a.min.z, a.max.z);
                other.id != id
                    && a.max.y > p.y + 1e-5
                    && a.min.y < p.y + h - 1e-5
                    && x * x + z * z < c.config.radius.powi(2) - 1e-6
            }) {
                return false;
            }
        }
        if !self.statics.translate_box(id, delta) {
            return false;
        }
        for e in self.world.iter_mut().filter(|e| rider(e)) {
            e.transform.position += delta;
        }
        self.wake_all();
        true
    }

    pub fn remove_static(&mut self, id: ColliderId) -> bool {
        if self.shuttle.is_some_and(|(key, _)| key == id) {
            self.shuttle = None;
        }
        self.wake_all();
        self.ground = None;
        self.statics.remove(id)
    }
    pub fn set_static_material(&mut self, id: ColliderId, friction: f32, restitution: f32) -> bool {
        self.statics.set_material(id, friction, restitution)
    }

    pub fn set_ground(
        &mut self,
        solids: &[f32],
        palette: &[f32],
        layers: &[u8],
        roads: &[f32],
    ) -> bool {
        let Some(g) = crate::surface::Ground::new(&self.statics, solids, palette, layers, roads)
        else {
            return false;
        };
        self.ground = Some(g);
        true
    }
    pub fn probe_ground(&self, p: Vec3, r: f32, h: f32) -> Option<[f32; 5]> {
        self.ground
            .as_ref()
            .map(|g| g.probe(&self.statics, p, r, h))
    }
    pub fn clear_statics(&mut self) {
        self.shuttle = None;
        self.wake_all();
        self.ground = None;
        self.statics.clear();
    }

    /// Centerline used only by the optional course controller.
    pub fn set_route(&mut self, route: Vec<Vec2>) {
        self.route = route;
    }
    pub(crate) fn prepare_queries(&mut self) {
        self.statics.update_index();
    }

    pub fn statics(&self) -> &StaticColliders {
        &self.statics
    }

    /// Contacts resolved during the last tick.
    pub fn last_contacts(&self) -> u32 {
        self.last_contacts
    }

    pub fn config(&self) -> &EngineConfig {
        &self.config
    }

    pub fn world(&self) -> &World {
        &self.world
    }

    pub fn world_mut(&mut self) -> &mut World {
        self.wake_all();
        &mut self.world
    }

    pub fn spawn(&mut self, transform: Transform) -> EntityId {
        self.world.spawn(transform)
    }

    /// Spawns a vehicle entity on the ground plane, facing `yaw`.
    pub fn spawn_vehicle(&mut self, position: Vec3, yaw: f32, params: VehicleParams) -> EntityId {
        let vehicle = Vehicle::new(params, yaw);
        let transform = Transform {
            rotation: vehicle.rotation(),
            ..Transform::from_position(position)
        };
        let id = self.world.spawn(transform);
        let car = self.world.get_mut(id).expect("just spawned");
        car.car_spawn = Some((position, yaw));
        car.vehicle = Some(vehicle);
        id
    }

    /// Spawns a character controller with its feet at `position`; this is
    /// also its respawn point. `None` if the config is invalid.
    pub fn spawn_character(
        &mut self,
        position: Vec3,
        yaw: f32,
        config: crate::controller::CharacterConfig,
    ) -> Option<EntityId> {
        if !config.is_valid() || !position.is_finite() || !yaw.is_finite() {
            return None;
        }
        let ch = crate::controller::Character::new(config, position, yaw);
        let id = self.world.spawn(Transform {
            rotation: ch.rotation(),
            ..Transform::from_position(position)
        });
        self.world.get_mut(id).expect("just spawned").character = Some(ch);
        Some(id)
    }

    /// Puts a character back to its spawn point. False if `id` has none.
    pub fn respawn_character(&mut self, id: EntityId) -> bool {
        let Some(e) = self.world.get_mut(id) else {
            return false;
        };
        let Some(mut ch) = e.character else {
            return false;
        };
        let mut p = e.transform.position;
        ch.respawn(&mut p);
        e.teleport(Transform {
            rotation: ch.rotation(),
            ..Transform::from_position(p)
        });
        e.velocity = Velocity::default();
        e.character = Some(ch);
        self.signals.emit(self.tick, 4, id, 0);
        true
    }

    pub fn despawn(&mut self, id: EntityId) -> bool {
        let removed = self.world.despawn(id);
        if removed {
            self.physics.joints.prune(&self.world);
            self.wake_all();
        }
        removed
    }

    pub fn input(&self) -> InputState {
        self.input
    }

    /// Sets the input used by all following ticks until changed again.
    pub fn set_input(&mut self, input: InputState) {
        self.input = input;
    }

    /// Install rules before the first tick. Failed installation leaves the actor unchanged.
    pub fn configure_round(&mut self, actor: EntityId, rules: crate::round::Rules) -> bool {
        if self.tick != 0
            || self.game.is_some()
            || self.player_count() > 1
            || self.explore.is_some()
            || self.recording.is_some()
            || self.playback.is_some()
        {
            return false;
        }
        let Some(mut round) = crate::round::Round::new(actor, rules) else {
            return false;
        };
        if !round.place(
            &mut self.world,
            &self.statics,
            self.config.arena_half_extent,
        ) {
            return false;
        }
        self.round = Some(crate::round::Roster::single(round));
        true
    }
    pub fn round_state(&self) -> Option<[u32; 8]> {
        self.round.as_ref()?.states().next()
    }
    pub fn configure_players(&mut self, roles: &[u8]) -> bool {
        if self.tick != 0 || self.recording.is_some() || self.playback.is_some() {
            return false;
        }
        self.round.as_mut().is_some_and(|r| {
            r.expand(
                roles,
                &mut self.world,
                &self.statics,
                self.config.arena_half_extent,
            )
        })
    }
    pub fn player_count(&self) -> usize {
        self.round.as_ref().map_or(1, |r| r.len())
    }
    pub fn set_inputs(&mut self, inputs: &[InputState]) -> bool {
        if self.round.as_mut().is_some_and(|r| r.set_inputs(inputs)) {
            self.input = inputs[0];
            true
        } else {
            false
        }
    }
    pub fn standings(&self, out: &mut [u32]) -> bool {
        self.round.as_ref().is_some_and(|r| r.standings(out))
    }

    /// Advances the simulation by a frame time in seconds and runs as many
    /// fixed ticks as fit. Returns the number of ticks executed.
    pub fn update(&mut self, frame_dt: f64) -> u32 {
        if !frame_dt.is_finite() || frame_dt <= 0.0 {
            return 0;
        }
        let fixed_dt = self.config.fixed_dt;
        self.accumulator += frame_dt.min(self.config.max_frame_dt);

        let mut steps = 0;
        // A 144 Hz frame sequence may land a few ulps below a 60 Hz tick.
        let tolerance = fixed_dt * 1e-12;
        while self.accumulator + tolerance >= fixed_dt && steps < self.config.max_steps_per_update {
            if self
                .playback
                .as_ref()
                .is_some_and(|pb| pb.cursor >= pb.replay.ticks())
            {
                self.accumulator = 0.;
                break;
            }
            self.step();
            self.accumulator = (self.accumulator - fixed_dt).max(0.);
            steps += 1;
            if self.playback.is_none() && self.round.as_ref().is_some_and(|r| r.ended()) {
                self.accumulator = 0.;
                break;
            }
        }
        if self.accumulator >= fixed_dt {
            // Could not catch up: drop the backlog instead of piling it up.
            self.accumulator %= fixed_dt;
        }
        steps
    }

    /// Executes exactly one fixed tick, independent of the accumulator.
    pub fn step(&mut self) {
        self.step_profiled(&mut |_| {});
    }

    /// Same fixed tick with optional phase boundaries for an external profiler.
    /// No markers are emitted when the body solver is bypassed.
    pub fn step_profiled(&mut self, mark: &mut dyn FnMut(crate::physics::Phase)) {
        if self
            .playback
            .as_ref()
            .is_some_and(|pb| pb.cursor >= pb.replay.ticks())
        {
            return;
        }
        let dt = self.config.fixed_dt as f32;
        let mut inputs = crate::round::Inputs::default();
        if let Some(pb) = &self.playback {
            let n = pb.replay.players;
            inputs[..n].copy_from_slice(&pb.replay.inputs[pb.cursor * n..(pb.cursor + 1) * n]);
        } else if let Some(r) = &self.round {
            inputs = r.commands(&self.world, self.input);
        } else {
            inputs[0] = self.input;
        }
        let input = inputs[0];
        if self.game.as_ref().is_some_and(game::Game::ended) {
            self.tick += 1;
            self.after_step(inputs);
            return;
        }
        let arena = self.config.arena_half_extent;
        let mut contacts = 0;
        if let Some(s) = &mut self.physics.samples {
            s.clear();
        }
        self.statics.update_index();
        if let Some(round) = &mut self.round
            && !round.before(
                &inputs,
                &mut self.world,
                &self.statics,
                arena,
                &mut self.signals,
                self.tick + 1,
            )
        {
            self.last_contacts = 0;
            self.tick += 1;
            self.signals.observe(&self.world, self.tick);
            self.after_step(inputs);
            return;
        }
        self.advance_shuttle();
        self.interact(input);
        self.physics.joints.bind(&mut self.world);
        // Edits to geometry, configuration and world_mut wake the world;
        // local impulses wake at least one member and resume island detection.
        if self.sleep
            && self.game.is_none()
            && self.round.is_none()
            && self.explore.is_none()
            && !self.world.is_empty()
            && self
                .world
                .iter()
                .all(|e| e.idle == 30 && e.velocity == Velocity::default())
        {
            for e in self.world.iter_mut() {
                e.previous_transform = e.transform;
            }
            self.physics.dormant_tick();
            self.senses
                .observe(&self.world, &self.statics, &[], &[], dt, self.tick + 1);
            self.tick += 1;
            self.signals.observe(&self.world, self.tick);
            self.after_step(inputs);
            return;
        }
        let cfg = self.physics_config;
        if self.explore.as_ref().is_some_and(|x| {
            [x.driver, x.car, x.npc]
                .iter()
                .any(|id| !self.world.contains(*id))
        }) {
            self.explore = None;
        }
        let npc_input = self
            .explore
            .as_mut()
            .map(|x| x.before(&mut self.world, &self.statics, input));
        let mut chars = 0;
        if let Some(team) = &mut self.patrol {
            team.steer(&mut self.world, dt);
        }
        let mut bodies = false;
        for entity in self.world.iter_mut() {
            entity.previous_transform = entity.transform;
            if self.sleep && entity.idle >= 30 && entity.velocity == Velocity::default() {
                bodies = true;
                continue;
            }
            let mut input = if let Some(r) = &self.round
                && r.len() > 1
                && (entity.character.is_some() || entity.vehicle.is_some() || entity.body.is_none())
            {
                let Some(command) = r.command(entity.id(), &inputs) else {
                    continue;
                };
                command
            } else {
                input
            };
            if let Some(command) = self
                .patrol
                .as_ref()
                .and_then(|team| team.command(entity.id()))
            {
                input = command;
            }
            if (entity.character.is_some() && input.has(InputState::ACTION_DRIVING))
                || (entity.vehicle.is_some() && input.has(InputState::ACTION_ON_FOOT))
            {
                input = InputState::default();
            }
            if let Some(x) = &self.explore {
                if entity.id() == x.driver && x.riding {
                    continue;
                }
                if entity.id() == x.npc {
                    input = npc_input.unwrap()
                }
                if entity.id() == x.car && !x.riding {
                    input = InputState::with_actions(Vec2::ZERO, InputState::ACTION_HANDBRAKE);
                }
            }
            let id = entity.id();
            if self.round.is_none() && input.has(InputState::ACTION_RESPAWN) {
                if let Some(ch) = entity.character.as_mut() {
                    ch.respawn(&mut entity.transform.position);
                    entity.transform.rotation = ch.rotation();
                    entity.previous_transform = entity.transform;
                    entity.velocity = Velocity::default();
                    self.signals.emit(self.tick + 1, 4, id, 0);
                    continue;
                }
                if let Some((pos, yaw)) = entity.car_spawn
                    && let Some(v) = entity.vehicle.as_mut()
                {
                    v.reset(yaw);
                    entity.transform.position = pos;
                    entity.transform.rotation = v.rotation();
                    entity.previous_transform = entity.transform;
                    entity.velocity = Velocity::default();
                    self.signals.emit(self.tick + 1, 4, id, 0);
                    continue;
                }
            }
            apply_player_input(entity, input, dt);
            if input.has(InputState::ACTION_FOLLOW_ROUTE)
                && let Some(car) = entity.vehicle
            {
                let p = entity.transform.position;
                input = crate::navigation::follow_route(
                    &self.route,
                    Vec2::new(p.x, p.z),
                    car.state.yaw,
                    entity.velocity.linear.length(),
                );
            }
            let suspended = entity.vehicle.is_some_and(|v| v.suspension.is_some());
            if let Some(car) = entity.vehicle.as_mut()
                && let Some(suspension) = car.suspension.as_mut()
            {
                let coeff = crate::suspension::update(
                    suspension,
                    crate::suspension::WheelGeometry {
                        heading: crate::vehicle::forward(car.state.yaw),
                        wheelbase: car.params.wheelbase,
                        rolling_resistance: car.params.rolling_resistance,
                    },
                    &mut entity.transform.position,
                    &mut entity.velocity.linear.y,
                    &self.statics,
                    self.ground.as_ref(),
                    dt,
                );
                apply_vehicle(entity, input, dt, coeff);
            } else if entity.vehicle.is_some() {
                let coeff = self.ground.as_ref().map_or([-1.; 2], |g| {
                    g.contact(
                        &self.statics,
                        entity.transform.position - Vec3::Y * VEHICLE_RIDE_HEIGHT,
                    )
                });
                apply_vehicle(entity, input, dt, coeff);
                if self.statics.slopes
                    && let Some((_, n, grip)) = self.statics.support(
                        entity.transform.position - Vec3::Y * VEHICLE_RIDE_HEIGHT,
                        0.65,
                    )
                {
                    let slide = (cfg.gravity - n * cfg.gravity.dot(n)) * dt;
                    entity.velocity.linear += Vec3::new(slide.x, 0., slide.z) / (1. + grip);
                }
            }
            if let Some(mut ch) = entity.character {
                chars += 1;
                if let Some(game) = &mut self.game {
                    game.movement(id, &mut ch, &mut input)
                }
                let (hit, respawn) = crate::controller::step_character(
                    &mut ch,
                    &mut entity.transform.position,
                    input,
                    &self.statics,
                    &mut self.controller_scratch,
                    dt,
                );
                if ch.state.jumped {
                    self.signals.emit(self.tick + 1, 6, id, 0);
                }
                if hit {
                    self.signals.emit(self.tick + 1, 3, id, 0);
                }
                if respawn && !self.round.as_mut().is_some_and(|r| r.fall(id)) {
                    self.signals.emit(self.tick + 1, 4, id, 0);
                }
                entity.transform.rotation = ch.rotation();
                entity.velocity.linear = ch.state.velocity;
                entity.character = Some(ch);
                if let Some(half_extent) = arena {
                    confine_to_arena(entity, half_extent);
                }
                continue;
            }
            let before = contacts;
            let incoming = entity.velocity.linear;
            if let Some(crate::Collider {
                shape: crate::Shape::Obb { rotation, .. },
                ..
            }) = entity.collider.as_mut()
            {
                *rotation = entity.transform.rotation;
            }
            match (entity.body, entity.collider) {
                (Some(body), Some(collider)) => {
                    bodies = true;
                    contacts += step_body(
                        entity,
                        (body, collider),
                        &self.statics,
                        &mut self.scratch,
                        &cfg,
                        dt,
                        (self.sleep, self.physics.samples.as_mut()),
                    );
                }
                _ => {
                    bodies |= entity.body.is_some();
                    integrate(entity, dt);
                    if let Some(crate::Collider {
                        shape: crate::Shape::Obb { rotation, .. },
                        ..
                    }) = entity.collider.as_mut()
                    {
                        *rotation = entity.transform.rotation;
                    }
                    if let Some(collider) = entity.collider {
                        contacts += self.statics.resolve_with(
                            &collider,
                            &mut entity.transform.position,
                            &mut entity.velocity.linear,
                            &mut self.scratch,
                        );
                    }
                }
            }
            if contacts > before {
                if self.senses.enabled() {
                    let delta = incoming.distance(entity.velocity.linear);
                    if delta > 1.5 {
                        self.senses.impact(
                            entity.transform.position,
                            delta * entity.body.map_or(1., |b| b.mass),
                        );
                    }
                }
                self.signals.emit(self.tick + 1, 3, id, 0);
            }
            if !suspended
                && entity.vehicle.is_some()
                && self.statics.slopes
                && let Some((p, n, _)) = self.statics.support(
                    entity.transform.position - Vec3::Y * VEHICLE_RIDE_HEIGHT,
                    0.65,
                )
            {
                entity.transform.position.y = p.y + VEHICLE_RIDE_HEIGHT;
                entity.transform.rotation =
                    Quat::from_rotation_arc(Vec3::Y, n) * entity.transform.rotation;
            } else if !suspended
                && entity.vehicle.is_some()
                && let Some(t) = self.statics.terrain()
                && t.inside(entity.transform.position.x, entity.transform.position.z)
                && !t.is_hole(entity.transform.position.x, entity.transform.position.z)
            {
                let p = entity.transform.position;
                entity.transform.position.y = t.height_at(p.x, p.z) + VEHICLE_RIDE_HEIGHT;
                entity.velocity.linear.y = 0.0;
            }
            if let Some(half_extent) = arena {
                confine_to_arena(entity, half_extent);
            }
        }
        if let Some(x) = &self.explore {
            x.separate_car(&mut self.world, &self.statics);
        }
        let seated = self
            .explore
            .as_ref()
            .filter(|x| x.riding)
            .map(|x| (x.driver, x.car));
        if let Some((id, car)) = seated {
            let p = self.world.get(car).unwrap().transform.position;
            self.world.get_mut(id).unwrap().transform.position = p;
        }
        if chars > 1 {
            contacts += crate::controller::separate(
                self.world.as_mut_slice(),
                seated.map(|x| x.0),
                &self.statics,
                &mut self.controller_scratch,
            );
        }
        if bodies {
            contacts += self.physics.step(
                self.world.as_mut_slice(),
                &self.statics,
                &cfg,
                dt,
                self.sleep,
                mark,
            );
            if self.senses.enabled() {
                for (p, impulse) in self.physics.static_impacts() {
                    self.senses.impact(p, impulse);
                }
            }
            if chars > 0 {
                contacts += crate::interaction::contacts(
                    self.world.as_mut_slice(),
                    seated.map(|s| s.0),
                    &self.statics,
                    &mut self.controller_scratch,
                );
            }
        } else {
            self.physics.clear();
        }
        let prior_breaks = self.fractures.events.len();
        self.fractures.resolve(&mut self.world, self.tick + 1);
        if self.fractures.events.len() != prior_breaks {
            self.physics.joints.prune(&self.world);
        }
        self.senses.observe(
            &self.world,
            &self.statics,
            self.physics.events(),
            &self.fractures.events[prior_breaks..],
            dt,
            self.tick + 1,
        );
        if let Some(team) = &mut self.patrol {
            team.decide(&self.world, self.senses.observers(), dt);
        }
        if let Some(round) = &mut self.round {
            round.after(
                &mut self.world,
                &self.statics,
                arena,
                &mut self.signals,
                self.tick + 1,
            );
        }
        self.advance_game(input);
        self.last_contacts = contacts;
        self.tick += 1;
        self.signals.observe(&self.world, self.tick);
        self.after_step(inputs);
    }

    fn after_step(&mut self, inputs: crate::round::Inputs) {
        if let Some(rec) = &mut self.recording {
            rec.inputs.extend_from_slice(&inputs[..rec.players]);
            if (self.tick - rec.start_tick).is_multiple_of(u64::from(rec.checkpoint_interval)) {
                let hash = self.state_hash();
                if let Some(rec) = &mut self.recording {
                    rec.checkpoints.push((self.tick, hash));
                    if let Some(r) = &self.round {
                        rec.rounds.extend(r.states());
                    }
                }
            }
        }
        let Some(pb) = &mut self.playback else {
            return;
        };
        if pb.cursor >= pb.replay.ticks() {
            return;
        }
        pb.cursor += 1;
        let due = pb
            .replay
            .checkpoints
            .get(pb.next_checkpoint)
            .is_some_and(|&(tick, _)| tick == self.tick);
        if due {
            let expected = pb.replay.checkpoints[pb.next_checkpoint].1;
            let mismatch = self.round.as_ref().and_then(|r| {
                r.states().enumerate().find_map(|(slot, actual)| {
                    let expected = pb.replay.rounds[pb.next_checkpoint * r.len() + slot];
                    let i = expected.iter().zip(actual).position(|(&x, y)| x != y)?;
                    Some((slot, Some(i), u64::from(expected[i]), u64::from(actual[i])))
                })
            });
            pb.next_checkpoint += 1;
            let actual = self.state_hash();
            let (slot, field, expected, actual) = mismatch.unwrap_or((0, None, expected, actual));
            let pb = self.playback.as_mut().expect("checked above");
            pb.checked += 1;
            if actual != expected && pb.divergence.is_none() {
                pb.divergence = Some(Divergence {
                    tick: self.tick,
                    field,
                    slot,
                    expected,
                    actual,
                });
            }
        }
    }

    // --- Replay ---------------------------------------------------------

    /// Starts recording inputs from the current state. `meta` is stored
    /// as-is; a checkpoint hash is taken every `checkpoint_interval` ticks.
    pub fn start_recording(&mut self, meta: Vec<u8>, checkpoint_interval: u32) {
        self.playback = None;
        self.recording = Some(Replay {
            fixed_dt: self.config.fixed_dt,
            start_tick: self.tick,
            initial_hash: self.state_hash(),
            checkpoint_interval: checkpoint_interval.max(1),
            meta,
            players: self.player_count(),
            inputs: Vec::new(),
            checkpoints: Vec::new(),
            rounds: Vec::new(),
        });
    }

    pub fn is_recording(&self) -> bool {
        self.recording.is_some()
    }

    /// Ends the recording; the final state is always stored as checkpoint.
    pub fn stop_recording(&mut self) -> Option<Replay> {
        let mut replay = self.recording.take()?;
        if replay.checkpoints.last().map(|c| c.0) != Some(self.tick) {
            replay.checkpoints.push((self.tick, self.state_hash()));
            if let Some(r) = &self.round {
                replay.rounds.extend(r.states());
            }
        }
        Some(replay)
    }

    /// Starts playing a replay from the current state. The current state
    /// must equal the recorded start state (rebuild the scene first).
    pub fn start_playback(&mut self, replay: Replay) -> Result<(), PlaybackError> {
        let actual = self.state_hash();
        if replay.players != self.player_count()
            || !replay.inputs.len().is_multiple_of(replay.players)
            || self.round.is_some() == replay.rounds.is_empty()
            || (self.round.is_some()
                && (replay.fixed_dt != self.config.fixed_dt
                    || replay.rounds.len() != replay.checkpoints.len() * replay.players
                    || replay.start_tick != self.tick
                    || replay.inputs.is_empty()))
        {
            return Err(PlaybackError::InvalidRound);
        }
        if actual != replay.initial_hash {
            return Err(PlaybackError::InitialStateMismatch {
                expected: replay.initial_hash,
                actual,
            });
        }
        self.recording = None;
        self.config.fixed_dt = replay.fixed_dt;
        self.accumulator = 0.0;
        self.playback = Some(Playback {
            replay,
            cursor: 0,
            next_checkpoint: 0,
            checked: 0,
            divergence: None,
        });
        Ok(())
    }

    pub fn stop_playback(&mut self) {
        self.playback = None;
    }

    pub fn playback_status(&self) -> Option<PlaybackStatus> {
        self.playback.as_ref().map(|pb| PlaybackStatus {
            active: pb.cursor < pb.replay.ticks(),
            cursor: pb.cursor,
            length: pb.replay.ticks(),
            checkpoints_checked: pb.checked,
            divergence: pb.divergence,
        })
    }

    /// Runs the remaining playback as fast as possible.
    pub fn run_playback_to_end(&mut self) -> Option<PlaybackStatus> {
        while self.playback_status()?.active {
            self.step();
        }
        self.playback_status()
    }

    /// Changes the simulation frequency. The fraction of the current tick
    /// already accumulated is kept, so rendering does not jump.
    /// Returns `false` (and changes nothing) for invalid rates.
    pub fn set_tick_rate(&mut self, hz: f64) -> bool {
        // Replays depend on the tick length; keep it fixed while they run.
        if self.game.is_some()
            || self.round.is_some()
            || self.recording.is_some()
            || self.playback.is_some()
        {
            return false;
        }
        if !hz.is_finite() || !(1.0..=1000.0).contains(&hz) {
            return false;
        }
        let alpha = self.accumulator / self.config.fixed_dt;
        self.config.fixed_dt = 1.0 / hz;
        self.accumulator = alpha * self.config.fixed_dt;
        true
    }

    /// Deterministic 64-bit hash (FNV-1a) of the simulation state: tick and
    /// all entity ids, transforms and velocities in storage order. Two runs
    /// with identical setup and inputs must produce identical hashes.
    pub fn state_hash(&self) -> u64 {
        let mut hasher = Fnv1a::new();
        hasher.write_u64(self.tick);
        if let Some(g) = &self.grip {
            g.hash(&mut hasher)
        }
        if self.sleep {
            hasher.write_u64(0x534c454550);
        }
        for entity in self.world.iter() {
            entity.hash_into(&mut hasher);
        }
        self.physics.joints.hash_into(&mut hasher);
        self.statics.hash_into(&mut hasher);
        self.senses.hash_into(&mut hasher);
        if let Some(team) = &self.patrol {
            team.hash_into(&mut hasher);
        }
        if !self.fractures.events.is_empty() {
            hasher.write_u64(0x46524147);
            hasher.write_u64(self.fractures.events.len() as u64);
        }
        if let Some((id, start)) = self.shuttle {
            hasher.write_u64(0x53485554544c45);
            hasher.write_u64(u64::from(id.to_bits()));
            hasher.write_f32s(&[start]);
        }
        if let Some(g) = &self.ground {
            hasher.write_u64(g.digest());
        }
        // Solver settings matter only once bodies exist (phase-1 hashes unchanged).
        if self.world.iter().any(|e| e.body.is_some()) {
            self.physics_config.hash_into(&mut hasher);
            self.physics.hash_into(&mut hasher);
        }
        if let Some(x) = &self.explore {
            x.hash(&mut hasher)
        }
        if let Some(r) = &self.round {
            r.hash(&mut hasher);
        }
        if let Some(g) = &self.game {
            g.hash(&mut hasher);
        }
        hasher.finish()
    }

    /// Number of fixed ticks executed since creation or the last reset.
    pub fn tick(&self) -> u64 {
        self.tick
    }

    /// Simulated time in seconds (`tick * fixed_dt`, free of float drift).
    pub fn sim_time(&self) -> f64 {
        self.tick as f64 * self.config.fixed_dt
    }

    /// Discard fractional frame time when seeking to a discrete replay tick.
    pub fn align_playback_tick(&mut self) {
        if self.playback.is_some() {
            self.accumulator = 0.0;
        }
    }

    /// Fraction of the next tick already accumulated, in `[0, 1)`.
    /// Renderers blend the previous and current tick with it.
    pub fn alpha(&self) -> f32 {
        (self.accumulator / self.config.fixed_dt) as f32
    }

    /// Transforms of all entities, blended with [`Self::alpha`].
    pub fn interpolated_transforms(&self) -> impl ExactSizeIterator<Item = (EntityId, Transform)> {
        let alpha = self.alpha();
        self.world
            .iter()
            .map(move |e| (e.id(), e.interpolated_transform(alpha)))
    }

    /// Removes all entities, clears input and restarts clock and ids.
    pub fn reset(&mut self) {
        self.shuttle = None;
        self.sleep = false;
        self.statics.slopes = false;
        self.round = None;
        self.game = None;
        self.signals = Default::default();
        self.explore = None;
        self.route.clear();
        self.world.clear();
        self.input = InputState::default();
        self.grip = None;
        self.accumulator = 0.0;
        self.tick = 0;
        self.recording = None;
        self.playback = None;
        self.ground = None;
        self.statics.clear();
        self.last_contacts = 0;
        self.physics = PhysicsState::default();
        self.fractures = Default::default();
        self.senses = Default::default();
        self.patrol = None;
    }
}

/// Height of a vehicle's origin above the terrain surface.
pub const VEHICLE_RIDE_HEIGHT: f32 = 0.5;

fn apply_player_input(entity: &mut Entity, input: InputState, dt: f32) {
    let Some(controller) = entity.player else {
        return;
    };
    // Input y = forward = world −Z.
    let direction = Vec3::new(input.move_axis.x, 0.0, -input.move_axis.y);
    entity.velocity.linear.x = direction.x * controller.speed;
    entity.velocity.linear.z = direction.z * controller.speed;

    if direction.length_squared() > 1e-6 {
        // Local +Z faces the movement direction.
        let target = Quat::from_rotation_y(direction.x.atan2(direction.z));
        let blend = (PLAYER_TURN_RATE * dt).min(1.0);
        entity.transform.rotation = entity.transform.rotation.slerp(target, blend).normalize();
    }
}

fn apply_vehicle(entity: &mut Entity, input: InputState, dt: f32, coeff: [f32; 2]) {
    let Some(vehicle) = entity.vehicle.as_mut() else {
        return;
    };
    let linear = &mut entity.velocity.linear;
    let mut planar = Vec2::new(linear.x, linear.z);
    step_on_surface(vehicle, &mut planar, input, dt, coeff);
    *linear = Vec3::new(
        planar.x,
        if vehicle.suspension.is_some() {
            linear.y
        } else {
            0.
        },
        planar.y,
    );
    entity.velocity.angular = Vec3::ZERO;
    entity.transform.rotation = vehicle.rotation();
}

/// Gravity, damping, integration and static collision of one rigid body.
/// Fast bodies are moved in sub-steps so they cannot pass thin walls.
fn step_body(
    entity: &mut Entity,
    (body, collider): (crate::physics::Body, crate::collision::Collider),
    statics: &StaticColliders,
    scratch: &mut Vec<u32>,
    cfg: &PhysicsConfig,
    dt: f32,
    (sleep, mut trace): (bool, Option<&mut Vec<crate::physics::ContactSample>>),
) -> u32 {
    if body.kind == BodyKind::Static {
        entity.velocity = Default::default();
        return 0;
    }
    if body.kind == BodyKind::Dynamic {
        entity.velocity.linear += cfg.gravity * (body.gravity_scale * dt);
        if body.damping > 0.0 {
            entity.velocity.linear /= 1.0 + body.damping * dt;
        }
    }
    let mut collider = crate::collision::Collider {
        restitution: body.restitution,
        ..collider
    };
    let response = Response {
        restitution_threshold: cfg.restitution_threshold,
        friction: body.friction,
        combine: cfg.combine,
    };
    let parts = || {
        crate::entity::compound::parts(
            entity.compound.as_deref(),
            collider,
            entity.transform.rotation,
        )
    };
    let steps = parts()
        .map(|(c, _)| ccd_substeps(c.shape, entity.velocity.linear, dt, cfg))
        .max()
        .unwrap_or(1);
    let mut contacts = 0;
    let size = parts()
        .map(|(part, _)| match part.shape {
            crate::collision::Shape::Sphere { radius } => radius,
            crate::Shape::Aabb { half } | crate::Shape::Obb { half, .. } => half.min_element(),
        })
        .fold(f32::INFINITY, f32::min);
    let spin_steps = match collider.shape {
        crate::Shape::Obb { half, .. }
            if body.kind == BodyKind::Dynamic && entity.velocity.angular != Vec3::ZERO =>
        {
            rotation::steps(half, entity.velocity.angular, dt, size)
        }
        _ => 1,
    };
    let steps = steps.max(spin_steps);
    let h = dt / steps as f32;
    // Resolve initial penetration before a fast sweep can leave the obstacle
    // through its opposite face. No extra simulation time is consumed.
    let recover = body.kind == BodyKind::Dynamic
        && (entity.velocity.linear.length() * h > size || spin_steps > 1);
    for i in u32::from(!recover)..=steps {
        if i != 0
            && entity.velocity.angular != Vec3::ZERO
            && matches!(collider.shape, crate::Shape::Obb { .. })
        {
            if spin_steps > 1 {
                contacts +=
                    rotation::advance(entity, collider, statics, scratch, h, trace.as_deref_mut());
            } else if i == 1 {
                entity.transform.rotation = (Quat::from_scaled_axis(entity.velocity.angular * dt)
                    * entity.transform.rotation)
                    .normalize();
            }
            if let crate::Shape::Obb { rotation, .. } = &mut collider.shape {
                *rotation = entity.transform.rotation;
            }
            entity.collider.as_mut().expect("body collider").shape = collider.shape;
        }
        let parts = || {
            crate::entity::compound::parts(
                entity.compound.as_deref(),
                collider,
                entity.transform.rotation,
            )
        };
        let travel = if i == 0 {
            Vec3::ZERO
        } else {
            entity.velocity.linear * h
        };
        let start = entity.transform.position;
        let mut fraction = 1_f32;
        if body.kind == BodyKind::Dynamic && travel.length() > size {
            for (part, offset) in parts() {
                let p = start + offset;
                let len = travel.length();
                if let crate::Shape::Sphere { radius } = part.shape {
                    if !part.planar
                        && let Some(hit) = statics.sweep_ball(p, travel, radius)
                    {
                        fraction = fraction.min(hit.distance(p) / len);
                    }
                } else if let Some(t) = statics.sweep_box(&part, p, travel) {
                    fraction = fraction.min(t);
                }
                if let Some(hit) = statics.raycast(p, travel, len) {
                    fraction = fraction.min(hit.distance / len);
                }
            }
        }
        entity.transform.position += travel * fraction;
        if body.kind == BodyKind::Dynamic {
            for (part, offset) in parts() {
                let mut point = entity.transform.position + offset;
                let incoming = entity.velocity.linear;
                let count = statics.resolve_inner(
                    &part,
                    &mut point,
                    &mut entity.velocity.linear,
                    scratch,
                    response,
                    (entity.vehicle.is_none()
                        && !(sleep
                            && matches!(
                                collider.shape,
                                crate::Shape::Obb { .. } | crate::Shape::Aabb { .. }
                            )))
                    .then_some(&mut entity.velocity.angular),
                );
                if count > 0 {
                    if let Some(samples) = &mut trace {
                        let impulse = (entity.velocity.linear - incoming) * body.mass;
                        let normal = (point - entity.transform.position - offset)
                            .try_normalize()
                            .unwrap_or_else(|| impulse.normalize_or_zero());
                        if normal != Vec3::ZERO {
                            let mut anchor = point + crate::physics::support(part.shape, -normal);
                            let mut best = 0.;
                            statics.gather_with(
                                &part,
                                entity.transform.position + offset,
                                0.,
                                scratch,
                                |hit, _, shape| {
                                    let score = hit.normal.dot(normal) * hit.depth;
                                    if score > best {
                                        best = score;
                                        anchor = crate::physics::anchor(
                                            part.shape, point, hit.normal, shape,
                                        );
                                    }
                                },
                            );
                            samples.push(crate::physics::ContactSample {
                                point: anchor,
                                impulse,
                                normal,
                            });
                        }
                    }
                    entity.transform.position = point - offset;
                    contacts += count;
                }
            }
        }
    }
    let angular = entity.velocity.angular;
    if angular != Vec3::ZERO && !matches!(collider.shape, crate::Shape::Obb { .. }) {
        let delta = Quat::from_scaled_axis(angular * dt);
        entity.transform.rotation = (delta * entity.transform.rotation).normalize();
    }
    contacts
}

fn integrate(entity: &mut Entity, dt: f32) {
    let velocity = entity.velocity;
    entity.transform.position += velocity.linear * dt;
    if velocity.angular != Vec3::ZERO {
        let delta = Quat::from_scaled_axis(velocity.angular * dt);
        entity.transform.rotation = (delta * entity.transform.rotation).normalize();
    }
}

fn confine_to_arena(entity: &mut Entity, half_extent: f32) {
    let half_size = entity.transform.scale * 0.5;
    let position = &mut entity.transform.position;
    let velocity = &mut entity.velocity.linear;
    for (pos, vel, half) in [
        (&mut position.x, &mut velocity.x, half_size.x),
        (&mut position.z, &mut velocity.z, half_size.z),
    ] {
        let limit = (half_extent - half).max(0.0);
        if *pos > limit {
            *pos = limit;
            *vel = -vel.abs();
        } else if *pos < -limit {
            *pos = -limit;
            *vel = vel.abs();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::components::PlayerController;
    use glam::Vec2;

    const DT: f64 = 1.0 / 60.0;
    const EPS: f32 = 1e-4;

    fn engine() -> Engine {
        Engine::new(EngineConfig::default())
    }

    #[test]
    fn radial_impulse_respects_mass_radius_and_filters() {
        use crate::physics::Body;
        let mut sim = engine();
        let ids = [0., 1., -1., 2., 4., 5., 1., 1.].map(|x| {
            let id = sim.spawn(Transform::from_position(Vec3::X * x));
            sim.world_mut().get_mut(id).unwrap().body = Some(Body::dynamic(1.));
            id
        });
        sim.world_mut().get_mut(ids[2]).unwrap().body = Some(Body::dynamic(2.));
        sim.world_mut()
            .get_mut(ids[6])
            .unwrap()
            .body
            .as_mut()
            .unwrap()
            .trigger = true;
        sim.world_mut()
            .get_mut(ids[7])
            .unwrap()
            .body
            .as_mut()
            .unwrap()
            .kind = BodyKind::Kinematic;
        let before = sim.state_hash();
        assert_eq!(sim.radial_impulse(Vec3::NAN, 4., 8.), 0);
        assert_eq!(sim.radial_impulse(Vec3::ZERO, 0., 8.), 0);
        assert_eq!(sim.radial_impulse(Vec3::ZERO, 4., f32::INFINITY), 0);
        assert_eq!(sim.state_hash(), before);
        assert_eq!(sim.radial_impulse(Vec3::ZERO, 4., 8.), 4);
        let velocities = ids.map(|id| sim.world().get(id).unwrap().velocity.linear);
        assert_eq!(
            velocities,
            [
                Vec3::Y * 8.,
                Vec3::X * 6.,
                Vec3::X * (-3.),
                Vec3::X * 4.,
                Vec3::ZERO,
                Vec3::ZERO,
                Vec3::ZERO,
                Vec3::ZERO
            ]
        );
    }

    fn spawn_moving(engine: &mut Engine, position: Vec3, linear: Vec3) -> EntityId {
        let id = engine.spawn(Transform::from_position(position));
        engine.world_mut().get_mut(id).unwrap().velocity.linear = linear;
        id
    }

    fn spawn_player(engine: &mut Engine, speed: f32) -> EntityId {
        let id = engine.spawn(Transform::IDENTITY);
        engine.world_mut().get_mut(id).unwrap().player = Some(PlayerController { speed });
        id
    }

    fn position(engine: &Engine, id: EntityId) -> Vec3 {
        engine.world().get(id).unwrap().transform.position
    }

    #[test]
    fn frame_partitions_reach_same_tick() {
        for fps in [30, 60, 144] {
            let mut e = engine();
            for _ in 0..3 * fps {
                e.update(1.0 / fps as f64);
            }
            assert_eq!(e.tick(), 180);
            assert!(e.alpha() < 1e-9);
        }
    }

    #[test]
    fn one_frame_of_fixed_dt_runs_one_tick() {
        let mut engine = engine();
        assert_eq!(engine.update(DT), 1);
        assert_eq!(engine.tick(), 1);
    }

    #[test]
    fn short_frames_accumulate() {
        let mut engine = engine();
        assert_eq!(engine.update(DT * 0.6), 0);
        assert!((engine.alpha() - 0.6).abs() < EPS);
        assert_eq!(engine.update(DT * 0.6), 1);
        assert!((engine.alpha() - 0.2).abs() < EPS);
    }

    #[test]
    fn long_frame_runs_several_ticks() {
        let mut engine = engine();
        assert_eq!(engine.update(DT * 3.5), 3);
    }

    #[test]
    fn steps_per_update_are_capped_and_backlog_dropped() {
        let mut engine = engine();
        // 0.2 s would be 12 ticks; the cap is 8.
        assert_eq!(engine.update(0.2), 8);
        assert!(engine.alpha() < 1.0);
        assert_eq!(engine.update(DT), 1);
    }

    #[test]
    fn invalid_frame_times_are_ignored() {
        let mut engine = engine();
        for dt in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert_eq!(engine.update(dt), 0);
        }
        assert_eq!(engine.tick(), 0);
        assert_eq!(engine.alpha(), 0.0);
    }

    #[test]
    fn sim_time_follows_ticks() {
        let mut engine = engine();
        for _ in 0..120 {
            engine.update(DT);
        }
        assert_eq!(engine.tick(), 120);
        assert!((engine.sim_time() - 2.0).abs() < 1e-9);
    }

    #[test]
    fn velocity_moves_entity() {
        let mut engine = engine();
        let id = spawn_moving(&mut engine, Vec3::ZERO, Vec3::new(1.0, 0.0, -2.0));
        for _ in 0..60 {
            engine.step();
        }
        let p = position(&engine, id);
        assert!((p - Vec3::new(1.0, 0.0, -2.0)).length() < EPS, "{p}");
    }

    #[test]
    fn angular_velocity_rotates_entity() {
        let mut engine = engine();
        let id = engine.spawn(Transform::IDENTITY);
        let quarter_turn_per_second = Vec3::new(0.0, std::f32::consts::FRAC_PI_2, 0.0);
        engine.world_mut().get_mut(id).unwrap().velocity.angular = quarter_turn_per_second;
        for _ in 0..60 {
            engine.step();
        }
        let rotation = engine.world().get(id).unwrap().transform.rotation;
        let expected = Quat::from_rotation_y(std::f32::consts::FRAC_PI_2);
        assert!(rotation.angle_between(expected) < 1e-3);
    }

    #[test]
    fn player_follows_input() {
        let mut engine = engine();
        let player = spawn_player(&mut engine, 6.0);
        engine.set_input(InputState::new(Vec2::new(0.0, 1.0)));
        for _ in 0..30 {
            engine.step();
        }
        let p = position(&engine, player);
        // Forward is −Z; half a second at 6 units/s.
        assert!((p - Vec3::new(0.0, 0.0, -3.0)).length() < EPS, "{p}");
    }

    #[test]
    fn player_stops_without_input() {
        let mut engine = engine();
        let player = spawn_player(&mut engine, 6.0);
        engine.set_input(InputState::new(Vec2::new(1.0, 0.0)));
        engine.step();
        engine.set_input(InputState::default());
        let before = position(&engine, player);
        engine.step();
        assert_eq!(position(&engine, player), before);
    }

    #[test]
    fn player_turns_towards_movement() {
        let mut engine = engine();
        let player = spawn_player(&mut engine, 6.0);
        engine.set_input(InputState::new(Vec2::new(1.0, 0.0)));
        for _ in 0..60 {
            engine.step();
        }
        let rotation = engine.world().get(player).unwrap().transform.rotation;
        let facing = rotation * Vec3::Z;
        assert!((facing - Vec3::X).length() < 1e-3, "{facing}");
    }

    #[test]
    fn input_does_not_move_non_players() {
        let mut engine = engine();
        let id = engine.spawn(Transform::IDENTITY);
        engine.set_input(InputState::new(Vec2::new(1.0, 1.0)));
        engine.step();
        assert_eq!(position(&engine, id), Vec3::ZERO);
    }

    #[test]
    fn arena_reflects_moving_entities() {
        let mut engine = Engine::new(EngineConfig {
            arena_half_extent: Some(5.0),
            ..EngineConfig::default()
        });
        let id = spawn_moving(
            &mut engine,
            Vec3::new(4.4, 0.0, 0.0),
            Vec3::new(6.0, 0.0, 0.0),
        );
        engine.step(); // 4.4 + 0.1 = 4.5 = limit (5 - 0.5)
        engine.step();
        let entity = engine.world().get(id).unwrap();
        assert!(entity.transform.position.x <= 4.5 + EPS);
        assert!(entity.velocity.linear.x < 0.0);
    }

    #[test]
    fn arena_stops_player() {
        let mut engine = Engine::new(EngineConfig {
            arena_half_extent: Some(2.0),
            ..EngineConfig::default()
        });
        let player = spawn_player(&mut engine, 10.0);
        engine.set_input(InputState::new(Vec2::new(-1.0, 0.0)));
        for _ in 0..120 {
            engine.step();
        }
        assert!((position(&engine, player).x + 1.5).abs() < EPS);
    }

    #[test]
    fn interpolation_blends_last_two_ticks() {
        let mut engine = engine();
        let id = spawn_moving(&mut engine, Vec3::ZERO, Vec3::new(60.0, 0.0, 0.0));
        engine.update(DT * 1.5); // one tick to x = 1, half of the next accumulated
        let (render_id, transform) = engine.interpolated_transforms().next().unwrap();
        assert_eq!(render_id, id);
        assert!(
            (transform.position.x - 0.5).abs() < 1e-3,
            "{}",
            transform.position.x
        );
    }

    #[test]
    fn spawned_entity_does_not_interpolate_from_origin() {
        let mut engine = engine();
        engine.update(DT * 0.5);
        engine.spawn(Transform::from_position(Vec3::splat(3.0)));
        let (_, transform) = engine.interpolated_transforms().next().unwrap();
        assert_eq!(transform.position, Vec3::splat(3.0));
    }

    #[test]
    fn reset_clears_everything() {
        let mut engine = engine();
        spawn_player(&mut engine, 1.0);
        engine.set_input(InputState::new(Vec2::X));
        engine.update(DT * 2.5);
        engine.reset();
        assert_eq!(engine.tick(), 0);
        assert_eq!(engine.sim_time(), 0.0);
        assert_eq!(engine.alpha(), 0.0);
        assert!(engine.world().is_empty());
        assert_eq!(engine.input(), InputState::default());
        assert_eq!(engine.spawn(Transform::IDENTITY).to_bits(), 1);
    }

    #[test]
    fn tick_rate_can_change() {
        let mut engine = engine();
        assert!(engine.set_tick_rate(120.0));
        assert_eq!(engine.update(1.0 / 60.0), 2);
        assert!(!engine.set_tick_rate(0.0));
        assert!(!engine.set_tick_rate(f64::NAN));
        assert!((engine.config().fixed_dt - 1.0 / 120.0).abs() < 1e-12);
    }

    #[test]
    fn state_hash_detects_changes() {
        let mut a = engine();
        let mut b = engine();
        spawn_moving(&mut a, Vec3::ZERO, Vec3::X);
        spawn_moving(&mut b, Vec3::ZERO, Vec3::X);
        assert_eq!(a.state_hash(), b.state_hash());
        a.step();
        assert_ne!(a.state_hash(), b.state_hash());
        b.step();
        assert_eq!(a.state_hash(), b.state_hash());
        b.world_mut().iter_mut().next().unwrap().velocity.linear.x += 1e-6;
        assert_ne!(a.state_hash(), b.state_hash());
    }

    #[test]
    fn vehicle_entity_drives() {
        let mut engine = engine();
        let id = engine.spawn_vehicle(Vec3::new(0.0, 0.5, 0.0), 0.0, VehicleParams::default());
        engine.set_input(InputState::new(Vec2::new(0.0, 1.0)));
        for _ in 0..60 {
            engine.step();
        }
        let e = engine.world().get(id).unwrap();
        assert!(e.transform.position.z > 3.0, "{}", e.transform.position);
        assert_eq!(e.transform.position.y, 0.5);
        assert!(e.vehicle.unwrap().state.forward_speed > 8.0);
    }

    fn racing_setup() -> (Engine, EntityId) {
        let mut engine = Engine::new(EngineConfig {
            arena_half_extent: Some(50.0),
            ..EngineConfig::default()
        });
        let car = engine.spawn_vehicle(Vec3::new(0.0, 0.5, 0.0), 0.0, VehicleParams::default());
        crate::scenarios::spawn_swarm(&mut engine, 20, 3, 50.0);
        (engine, car)
    }

    fn scripted_input(tick: u32) -> InputState {
        let steer = ((tick / 40) % 3) as f32 - 1.0;
        let actions = if tick % 200 > 170 {
            InputState::ACTION_HANDBRAKE
        } else {
            0
        };
        InputState::with_actions(
            Vec2::new(steer, if tick % 300 < 250 { 1.0 } else { -1.0 }),
            actions,
        )
    }

    #[test]
    fn replay_reproduces_recording() {
        let (mut engine, _) = racing_setup();
        engine.start_recording(b"meta".to_vec(), 30);
        for tick in 0..600 {
            engine.set_input(scripted_input(tick));
            engine.update(DT * if tick % 3 == 0 { 1.7 } else { 0.8 });
        }
        let final_hash = engine.state_hash();
        let replay = engine.stop_recording().unwrap();
        assert!(!engine.is_recording());
        assert_eq!(replay.final_hash(), Some(final_hash));
        let replay = Replay::from_bytes(&replay.to_bytes()).unwrap();

        let (mut fresh, _) = racing_setup();
        fresh.start_playback(replay.clone()).unwrap();
        let status = fresh.run_playback_to_end().unwrap();
        assert!(!status.active);
        assert_eq!(status.divergence, None);
        assert_eq!(status.checkpoints_checked, replay.checkpoints.len());
        assert_eq!(fresh.state_hash(), final_hash);
    }

    #[test]
    fn playback_detects_divergence() {
        let (mut engine, _) = racing_setup();
        engine.start_recording(Vec::new(), 10);
        for tick in 0..300 {
            engine.set_input(scripted_input(tick));
            engine.step();
        }
        let replay = engine.stop_recording().unwrap();

        let (mut fresh, car) = racing_setup();
        fresh.start_playback(replay).unwrap();
        for _ in 0..100 {
            fresh.step();
        }
        // Change a parameter mid-run → state differs from here on.
        fresh
            .world_mut()
            .get_mut(car)
            .unwrap()
            .vehicle
            .as_mut()
            .unwrap()
            .params
            .grip = 2.0;
        let status = fresh.run_playback_to_end().unwrap();
        let divergence = status.divergence.expect("must detect the change");
        assert!(
            divergence.tick > 100 && divergence.tick <= 110,
            "{divergence:?}"
        );
    }

    #[test]
    fn playback_requires_matching_start_state() {
        let (mut engine, _) = racing_setup();
        engine.start_recording(Vec::new(), 10);
        engine.step();
        let replay = engine.stop_recording().unwrap();
        let mut other = Engine::new(EngineConfig::default());
        assert!(matches!(
            other.start_playback(replay),
            Err(PlaybackError::InitialStateMismatch { .. })
        ));
    }

    #[test]
    fn tick_rate_is_locked_while_recording() {
        let mut engine = engine();
        engine.start_recording(Vec::new(), 10);
        assert!(!engine.set_tick_rate(120.0));
        engine.stop_recording();
        assert!(engine.set_tick_rate(120.0));
    }

    #[test]
    fn vehicle_collides_with_wall() {
        use crate::collision::Collider;
        let mut engine = engine();
        engine
            .add_static(StaticShape::Box {
                center: Vec3::new(0.0, 1.0, 20.0),
                half: Vec3::new(10.0, 1.0, 0.5),
                yaw: 0.0,
            })
            .unwrap();
        let car = engine.spawn_vehicle(Vec3::new(0.0, 0.5, 0.0), 0.0, VehicleParams::default());
        engine.world_mut().get_mut(car).unwrap().collider = Some(Collider {
            planar: true,
            ..Collider::sphere(1.2)
        });
        engine.set_input(InputState::new(Vec2::new(0.0, 1.0)));
        let mut max_contacts = 0;
        for _ in 0..300 {
            engine.step();
            max_contacts = max_contacts.max(engine.last_contacts());
        }
        let e = engine.world().get(car).unwrap();
        assert!(max_contacts > 0);
        assert!(
            e.transform.position.z <= 19.5 - 1.2 + 1e-3,
            "{}",
            e.transform.position
        );
        assert_eq!(e.transform.position.y, 0.5);
    }

    #[test]
    fn vehicle_rides_on_terrain() {
        let mut engine = engine();
        // Ramp rising 1 m per 10 m along +Z.
        let mut h = Vec::new();
        for j in 0..11 {
            for _ in 0..11 {
                h.push(j as f32);
            }
        }
        engine.set_terrain(Some(
            Heightfield::new(11, 11, 10.0, glam::Vec2::new(-50.0, -50.0), h, None).unwrap(),
        ));
        let car = engine.spawn_vehicle(Vec3::new(0.0, 0.0, -40.0), 0.0, VehicleParams::default());
        engine.set_input(InputState::new(Vec2::new(0.0, 1.0)));
        for _ in 0..180 {
            engine.step();
        }
        let p = engine.world().get(car).unwrap().transform.position;
        assert!(p.z > -30.0, "drove {p}");
        let expected = (p.z + 50.0) / 10.0 + VEHICLE_RIDE_HEIGHT;
        assert!((p.y - expected).abs() < 1e-4, "{p}");
        assert_eq!(engine.height_at(0.0, 0.0), Some(5.0));
        assert!(engine.normal_at(0.0, 0.0).unwrap().z < 0.0);
        assert_eq!(engine.height_at(100.0, 0.0), None);
    }

    #[test]
    fn shuttle_carries_rider_and_resets() {
        let mut a = engine();
        let platform = a
            .add_static(StaticShape::Box {
                center: Vec3::ZERO,
                half: Vec3::ONE,
                yaw: 0.,
            })
            .unwrap();
        let id = a.spawn_character(Vec3::Y, 0., Default::default()).unwrap();
        let hash = a.state_hash();
        assert!(a.set_shuttle(platform));
        assert_ne!(hash, a.state_hash());
        assert!(!a.move_platform(platform, Vec3::Z * 0.1));
        for _ in 0..180 {
            a.step();
        }
        let feet = a.world().get(id).unwrap().transform.position;
        assert!((feet.z + 6.).abs() < 0.05);
        assert!(a.foot_support(feet).is_some());
        assert!(a.foot_support(Vec3::Y).is_none());
        a.reset();
        assert_eq!(a.shuttle_z(), None);
    }

    #[test]
    fn platform_motion_preserves_identity_and_invalidates_the_grid() {
        let mut a = engine();
        let id = a
            .add_static(StaticShape::Box {
                center: Vec3::ZERO,
                half: Vec3::ONE,
                yaw: 0.,
            })
            .unwrap();
        a.step();
        let hash = a.state_hash();
        assert!(!a.move_platform(id, Vec3::X));
        assert_eq!(hash, a.state_hash());
        assert!(a.move_platform(id, Vec3::Y * 0.1));
        assert_ne!(hash, a.state_hash());
        a.step();
        let hit = a.statics().raycast(Vec3::Y * 2., -Vec3::Y, 3.).unwrap();
        assert_eq!(hit.id, id);
        assert!((hit.distance - 0.9).abs() < EPS);
    }

    #[test]
    fn statics_are_part_of_state_hash_and_reset() {
        let mut a = engine();
        let b = engine();
        a.add_static(StaticShape::Sphere {
            center: Vec3::ZERO,
            radius: 1.0,
        });
        assert_ne!(a.state_hash(), b.state_hash());
        a.reset();
        assert_eq!(a.state_hash(), b.state_hash());
        assert!(a.statics().is_empty());

        // Same bounds, different shape (rotated by 90°) → different hash.
        let mut c = engine();
        let mut d = engine();
        let half = Vec3::new(1.0, 1.0, 1.0);
        c.add_static(StaticShape::Box {
            center: Vec3::ZERO,
            half,
            yaw: 0.0,
        });
        d.add_static(StaticShape::Box {
            center: Vec3::ZERO,
            half,
            yaw: std::f32::consts::FRAC_PI_2,
        });
        assert_eq!(
            c.statics().iter().next().unwrap().bounds.max.x.round(),
            d.statics().iter().next().unwrap().bounds.max.x.round()
        );
        assert_ne!(c.state_hash(), d.state_hash());
    }

    #[test]
    fn collider_and_player_are_part_of_state_hash() {
        use crate::collision::Collider;
        let mut a = engine();
        let id = a.spawn(Transform::IDENTITY);
        let base = a.state_hash();
        a.world_mut().get_mut(id).unwrap().collider = Some(Collider::sphere(1.0));
        let with_collider = a.state_hash();
        assert_ne!(base, with_collider);
        a.world_mut().get_mut(id).unwrap().collider = Some(Collider::sphere(1.5));
        assert_ne!(with_collider, a.state_hash());
        a.world_mut().get_mut(id).unwrap().collider = None;
        a.world_mut().get_mut(id).unwrap().player = Some(PlayerController { speed: 5.0 });
        assert_ne!(base, a.state_hash());
    }

    #[test]
    fn simulation_is_deterministic() {
        fn run() -> Vec<Transform> {
            let mut engine = Engine::new(EngineConfig {
                arena_half_extent: Some(4.0),
                ..EngineConfig::default()
            });
            spawn_player(&mut engine, 5.0);
            for i in 0..5 {
                let id = spawn_moving(
                    &mut engine,
                    Vec3::splat(i as f32 * 0.5),
                    Vec3::new(3.0, 0.0, 2.0 - i as f32),
                );
                engine.world_mut().get_mut(id).unwrap().velocity.angular = Vec3::new(0.3, 1.0, 0.0);
            }
            for frame in 0..600 {
                let axis = Vec2::new(
                    ((frame / 50) % 3) as f32 - 1.0,
                    ((frame / 70) % 3) as f32 - 1.0,
                );
                engine.set_input(InputState::new(axis));
                engine.update(DT * (0.5 + (frame % 4) as f64 * 0.4));
            }
            engine.world().iter().map(|e| e.transform).collect()
        }
        assert_eq!(run(), run());
    }
}
