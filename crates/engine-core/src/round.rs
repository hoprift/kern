//! Per-participant tick-based rounds. The UI only reads the results.
use crate::{
    Character, Entity, EntityId, InputState, Shape, StaticColliders, Vehicle, World, hash::Fnv1a,
};
use glam::{Quat, Vec2, Vec3};

#[derive(Debug, Clone, Copy)]
pub struct Spawn {
    /// Ground position for either type of actor.
    pub feet: Vec3,
    pub yaw: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct Zone {
    pub center: Vec3,
    pub half: Vec3,
    pub yaw: f32,
    /// Zero marks an exclusion zone.
    pub points: u32,
}

impl Zone {
    fn contains(&self, p: Vec3) -> bool {
        let local = Quat::from_rotation_y(-self.yaw) * (p - self.center);
        local.abs().cmple(self.half).all()
    }
}

#[derive(Debug, Clone)]
pub struct Rules {
    pub countdown: u32,
    pub limit: u32,
    /// Zero means all goals. Otherwise win on reaching this many points.
    pub target: u32,
    pub ordered: bool,
    pub spawns: Vec<Spawn>,
    pub zones: Vec<Zone>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Phase {
    Countdown,
    Running,
    Won,
    Timeout,
    Blocked,
}

#[derive(Debug, Clone)]
pub(crate) struct Round {
    actor: EntityId,
    rules: Rules,
    phase: Phase,
    remaining: u32,
    elapsed: u32,
    score: u32,
    reached: u64,
    spawn: usize,
    held: u32,
    config_hash: u64,
}

fn radius(actor: &Entity) -> Option<f32> {
    if let Some(ch) = actor.character {
        return Some(ch.config.radius);
    }
    actor
        .collider
        .map(|c| match c.shape {
            Shape::Sphere { radius } => radius,
            Shape::Aabb { half } | Shape::Obb { half, .. } => half.x.hypot(half.z),
        })
        .or_else(|| actor.vehicle.map(|_| 1.2))
}

impl Round {
    pub(crate) fn new(actor: EntityId, mut rules: Rules) -> Option<Self> {
        if rules.spawns.is_empty()
            || rules.spawns.len() > 64
            || rules.zones.len() > 64
            || rules.limit == 0
            || rules.countdown > 3_600_000
            || rules.limit > 86_400_000
        {
            return None;
        }
        let mut h = Fnv1a::new();
        for n in [
            actor.to_bits(),
            rules.countdown,
            rules.limit,
            rules.target,
            rules.ordered as u32,
            rules.spawns.len() as u32,
        ] {
            h.write_u64(n.into());
        }
        for s in &rules.spawns {
            if !s.feet.is_finite() || !s.yaw.is_finite() {
                return None;
            }
            h.write_f32s(&s.feet.to_array());
            h.write_f32s(&[s.yaw]);
        }
        // Keep goal indices contiguous without changing their relative order.
        rules.zones.sort_by_key(|z| z.points == 0);
        let mut total = 0u32;
        for z in &rules.zones {
            if !z.center.is_finite()
                || !z.half.is_finite()
                || z.half.min_element() <= 0.
                || !z.yaw.is_finite()
            {
                return None;
            }
            total = total.checked_add(z.points)?;
            h.write_f32s(&z.center.to_array());
            h.write_f32s(&z.half.to_array());
            h.write_f32s(&[z.yaw]);
            h.write_u64(z.points.into());
        }
        if total == 0 || total < rules.target {
            return None;
        }
        Some(Self {
            actor,
            remaining: rules.countdown,
            phase: if rules.countdown > 0 {
                Phase::Countdown
            } else {
                Phase::Running
            },
            rules,
            elapsed: 0,
            score: 0,
            reached: 0,
            spawn: 0,
            held: 0,
            config_hash: h.finish(),
        })
    }

    pub(crate) fn state(&self) -> [u32; 8] {
        [
            self.phase as u32,
            self.remaining,
            self.elapsed,
            self.score,
            self.reached.count_ones(),
            self.spawn as u32,
            self.reached as u32,
            (self.reached >> 32) as u32,
        ]
    }
    pub(crate) fn hash(&self, h: &mut Fnv1a) {
        h.write_u64(self.config_hash);
        h.write_u64(self.held.into());
        for v in self.state() {
            h.write_u64(v.into());
        }
    }
    pub(crate) fn ended(&self) -> bool {
        !matches!(self.phase, Phase::Running | Phase::Countdown)
    }

    fn excluded(&self, p: Vec3) -> bool {
        self.rules
            .zones
            .iter()
            .any(|z| z.points == 0 && z.contains(p))
    }

    fn candidate(
        &self,
        world: &World,
        statics: &StaticColliders,
        arena: Option<f32>,
        s: Spawn,
        departing: &[EntityId],
    ) -> Option<Vec3> {
        let entity = world.get(self.actor)?;
        let r = radius(entity)?;
        let mut feet = s.feet;
        if arena.is_some_and(|a| feet.x.abs().max(feet.z.abs()) + r > a) {
            return None;
        }
        if let Some(t) = statics.terrain().filter(|t| t.inside(feet.x, feet.z)) {
            if t.is_hole(feet.x, feet.z) {
                return None;
            }
            let y = t.height_at(feet.x, feet.z);
            if !y.is_finite() || (feet.y - y).abs() > 1. {
                return None;
            }
            feet.y = y;
        } else if entity.character.is_some() {
            let hit = statics.raycast(feet + Vec3::Y * 0.25, Vec3::NEG_Y, 0.75)?;
            feet.y = hit.point.y;
        } else if statics.terrain().is_some() || feet.y.abs() > 0.5 {
            return None;
        }
        let mut p = feet;
        if let Some(ch) = entity.character {
            let top = ch.config.height - r;
            let steps = ((top - r) / r).ceil().clamp(1., 64.) as i32;
            for k in 0..=steps {
                let y = r + (top - r) * k as f32 / steps as f32;
                if statics.overlaps_sphere(feet + Vec3::Y * (y + 0.001), r) {
                    return None;
                }
            }
        } else if entity.vehicle.is_some() {
            p.y += crate::VEHICLE_RIDE_HEIGHT;
            if statics.blocks_spawn(&entity.collider?, p) {
                return None;
            }
        } else {
            return None;
        }
        if self.excluded(p) {
            return None;
        }
        for other in world
            .iter()
            .filter(|e| e.id() != self.actor && !departing.contains(&e.id()))
        {
            let Some(other_r) = radius(other) else {
                continue;
            };
            let delta = other.transform.position - p;
            if delta.y.abs() < 2. + other_r && Vec2::new(delta.x, delta.z).length() < r + other_r {
                return None;
            }
        }
        Some(p)
    }

    pub(crate) fn place(
        &mut self,
        world: &mut World,
        statics: &StaticColliders,
        arena: Option<f32>,
    ) -> bool {
        self.place_except(world, statics, arena, &[])
    }
    fn place_except(
        &mut self,
        world: &mut World,
        statics: &StaticColliders,
        arena: Option<f32>,
        departing: &[EntityId],
    ) -> bool {
        for (index, &s) in self.rules.spawns.iter().enumerate() {
            let Some(pos) = self.candidate(world, statics, arena, s, departing) else {
                continue;
            };
            let e = world.get_mut(self.actor).unwrap();
            if let Some(ch) = &mut e.character {
                *ch = Character::new(ch.config, pos, s.yaw);
                e.transform.rotation = ch.rotation();
            } else if let Some(v) = &mut e.vehicle {
                *v = Vehicle::new(v.params, s.yaw);
                e.transform.rotation = v.rotation();
                e.car_spawn = Some((pos, s.yaw));
            }
            e.transform.position = pos;
            e.previous_transform = e.transform;
            e.velocity = Default::default();
            self.spawn = index;
            return true;
        }
        self.phase = Phase::Blocked;
        false
    }

    pub(crate) fn requests_placement(&self, input: InputState) -> bool {
        let edge = input.actions & !self.held;
        edge & InputState::ACTION_RESTART != 0
            || (self.phase == Phase::Running && edge & InputState::ACTION_RESPAWN != 0)
    }
    pub(crate) fn blocked(&self) -> bool {
        self.phase == Phase::Blocked
    }
    /// Return true only if the physical world should advance this tick.
    pub(crate) fn before(
        &mut self,
        input: InputState,
        world: &mut World,
        statics: &StaticColliders,
        arena: Option<f32>,
        departing: &[EntityId],
    ) -> bool {
        let actions = input.actions & (InputState::ACTION_RESPAWN | InputState::ACTION_RESTART);
        let edge = actions & !self.held;
        self.held = actions;
        if edge & InputState::ACTION_RESTART != 0 {
            self.score = 0;
            self.reached = 0;
            self.elapsed = 0;
            self.remaining = self.rules.countdown;
            self.phase = if self.remaining == 0 {
                Phase::Running
            } else {
                Phase::Countdown
            };
            self.place_except(world, statics, arena, departing);
            return false;
        }
        if self.ended() {
            return false;
        }
        if self.remaining > 0 {
            self.remaining -= 1;
            if self.remaining == 0 {
                self.phase = Phase::Running;
            }
            return false;
        }
        self.elapsed += 1;
        if edge & InputState::ACTION_RESPAWN != 0 {
            self.place_except(world, statics, arena, departing);
            if self.elapsed == self.rules.limit && !self.ended() {
                self.phase = Phase::Timeout;
            }
            return false;
        }
        true
    }

    pub(crate) fn after(
        &mut self,
        world: &mut World,
        statics: &StaticColliders,
        arena: Option<f32>,
        fell: bool,
    ) -> bool {
        let Some(actor) = world.get(self.actor) else {
            self.phase = Phase::Blocked;
            return false;
        };
        let pos = actor.transform.position;
        let reset = fell || self.excluded(pos);
        if reset {
            self.place(world, statics, arena);
        } else {
            for (i, z) in self.rules.zones.iter().enumerate() {
                if z.points == 0 {
                    break;
                }
                let bit = 1u64 << i;
                if self.reached & bit != 0 {
                    continue;
                }
                if z.contains(pos) {
                    self.reached |= bit;
                    self.score += z.points;
                }
                if self.rules.ordered {
                    break;
                }
            }
            if (self.rules.target > 0 && self.score >= self.rules.target)
                || self.reached.count_ones() as usize
                    == self.rules.zones.iter().filter(|z| z.points > 0).count()
            {
                self.phase = Phase::Won;
            }
        }
        if self.elapsed == self.rules.limit && !self.ended() {
            self.phase = Phase::Timeout;
        }
        reset && self.phase != Phase::Blocked
    }
}

pub const MAX_PLAYERS: usize = 4;
pub(crate) type Inputs = [InputState; MAX_PLAYERS];

#[derive(Debug, Clone)]
struct Slot {
    round: Round,
    bot: bool,
    input: InputState,
    moving: bool,
    fell: bool,
}

impl Slot {
    fn new(round: Round, bot: bool) -> Self {
        Self {
            round,
            bot,
            input: InputState::default(),
            moving: false,
            fell: false,
        }
    }
    fn key(&self) -> (bool, u32, u32) {
        let r = &self.round;
        let won = r.phase == Phase::Won;
        (won, r.score, if won { u32::MAX - r.elapsed } else { 0 })
    }
    fn bot_input(&self, world: &World, index: usize, slots: &[Slot]) -> InputState {
        let r = &self.round;
        if r.phase != Phase::Running {
            return InputState::default();
        }
        let Some(e) = world.get(r.actor) else {
            return InputState::default();
        };
        let Some((_, goal)) = r
            .rules
            .zones
            .iter()
            .enumerate()
            .find(|(i, z)| z.points > 0 && r.reached & (1 << i) == 0)
        else {
            return InputState::default();
        };
        let mut delta = goal.center - e.transform.position;
        // Hold the starting lane through a wide gate. Narrow or offset gates require steering.
        let lane = r.rules.spawns[r.spawn].feet.x;
        if goal.yaw == 0. && (goal.center.x - lane).abs() < goal.half.x {
            delta.x = lane - e.transform.position.x;
        }
        let traffic = slots
            .iter()
            .filter(|s| s.round.actor != r.actor)
            .filter_map(|s| {
                let other = world.get(s.round.actor)?;
                let relative = other.transform.position - e.transform.position;
                (relative.y.abs() < 1.8).then_some(Vec2::new(relative.x, relative.z))
            });
        let (radius, reach) = if e.vehicle.is_some() {
            (2.1, 5. + e.velocity.linear.length() * 0.32)
        } else {
            (0.75, 2.)
        };
        let d =
            crate::navigation::avoid_traffic(Vec2::new(delta.x, delta.z), traffic, radius, reach);
        if let Some(car) = e.vehicle {
            // A gate is a through point, not a parking position. Look beyond it on straights.
            let cruise = 13. + index as f32 * 5.;
            let ahead = Vec2::new(car.state.yaw.sin(), car.state.yaw.cos());
            let aim = if d.normalize_or_zero().dot(ahead) > 0.98 {
                d + ahead * (cruise * cruise / 10.)
            } else {
                d
            };
            crate::navigation::drive_toward(aim, car.state.yaw, e.velocity.linear.length(), cruise)
        } else {
            let mut input = crate::navigation::walk_toward(d);
            if index == 1 {
                input.actions = InputState::ACTION_RUN;
            }
            if index == 3 {
                input.move_axis *= 0.9;
            }
            input
        }
    }
}

/// One world, one clock, a stable slot order for commands and replay snapshots.
#[derive(Debug, Clone)]
pub(crate) struct Roster {
    slots: Vec<Slot>,
}
impl Roster {
    pub fn single(round: Round) -> Self {
        Self {
            slots: vec![Slot::new(round, false)],
        }
    }
    pub fn len(&self) -> usize {
        self.slots.len()
    }
    pub fn ended(&self) -> bool {
        self.slots.iter().all(|s| s.round.ended())
    }
    pub fn states(&self) -> impl Iterator<Item = [u32; 8]> + '_ {
        self.slots.iter().map(|s| s.round.state())
    }
    pub fn hash(&self, h: &mut Fnv1a) {
        if self.len() > 1 {
            h.write_u64(self.len() as u64);
        }
        for s in &self.slots {
            if self.len() > 1 {
                h.write_u64(s.bot as u64);
            }
            s.round.hash(h);
        }
    }
    pub fn standings(&self, out: &mut [u32]) -> bool {
        if out.len() != self.len() * 11 {
            return false;
        }
        for (s, row) in self
            .slots
            .iter()
            .zip(out.as_chunks_mut::<11>().0.iter_mut())
        {
            row[0] = s.round.actor.to_bits();
            row[1] = s.bot as u32;
            row[2] = 1 + self.slots.iter().filter(|o| o.key() > s.key()).count() as u32;
            row[3..].copy_from_slice(&s.round.state());
        }
        true
    }
    pub fn expand(
        &mut self,
        roles: &[u8],
        world: &mut World,
        statics: &StaticColliders,
        arena: Option<f32>,
    ) -> bool {
        if self.len() != 1
            || !(2..=MAX_PLAYERS).contains(&roles.len())
            || roles[0] != 0
            || roles.iter().any(|&v| v > 1)
        {
            return false;
        }
        let first = &self.slots[0].round;
        let Some(template) = world.get(first.actor) else {
            return false;
        };
        let mut staged = world.clone();
        let mut added = Vec::new();
        for &role in &roles[1..] {
            let id = staged.spawn(template.transform);
            let e = staged.get_mut(id).unwrap();
            e.character = template.character;
            e.vehicle = template.vehicle;
            e.collider = template.collider;
            let mut r = Round::new(id, first.rules.clone()).unwrap();
            if !r.place(&mut staged, statics, arena) {
                return false;
            }
            added.push(Slot::new(r, role == 1));
        }
        *world = staged;
        self.slots.extend(added);
        true
    }
    pub fn set_inputs(&mut self, inputs: &[InputState]) -> bool {
        if inputs.len() != self.len() {
            return false;
        }
        for (s, &input) in self.slots.iter_mut().zip(inputs) {
            s.input = input;
        }
        true
    }
    pub fn commands(&self, world: &World, primary: InputState) -> Inputs {
        let mut result = Inputs::default();
        result[0] = primary;
        for (i, s) in self.slots.iter().enumerate().skip(1) {
            let mut input = if s.bot {
                s.bot_input(world, i, &self.slots)
            } else {
                s.input
            };
            // Restart belongs to the host. A respawn only affects its own actor.
            input.actions = (input.actions & !InputState::ACTION_RESTART)
                | (primary.actions & InputState::ACTION_RESTART);
            result[i] = input;
        }
        result
    }
    pub fn before(
        &mut self,
        inputs: &Inputs,
        world: &mut World,
        statics: &StaticColliders,
        arena: Option<f32>,
        signals: &mut crate::signals::Signals,
        tick: u64,
    ) -> bool {
        let mut pending = [EntityId::from_bits(0); MAX_PLAYERS];
        let mut count = 0;
        for (s, &input) in self.slots.iter().zip(inputs) {
            if s.round.requests_placement(input) {
                pending[count] = s.round.actor;
                count += 1;
            }
        }
        // Reserve in slot order. Ignore only actors that will vacate their position this tick.
        let mut old_spawns = [0usize; MAX_PLAYERS];
        for (old, slot) in old_spawns.iter_mut().zip(&self.slots) {
            *old = slot.round.spawn;
        }
        let backup = (count > 1).then(|| world.clone());
        let mut placed = 0;
        let mut failed = false;
        for (s, &input) in self.slots.iter_mut().zip(inputs) {
            s.fell = false;
            let place = s.round.requests_placement(input);
            if place {
                placed += 1;
            }
            s.moving = s
                .round
                .before(input, world, statics, arena, &pending[placed..count]);
            failed |= place && s.round.blocked();
        }
        if failed {
            if let Some(original) = backup {
                *world = original;
            }
            for (s, old) in self.slots.iter_mut().zip(old_spawns) {
                if pending[..count].contains(&s.round.actor) {
                    s.round.spawn = old;
                    s.round.phase = Phase::Blocked;
                }
            }
        } else {
            for id in &pending[..count] {
                signals.emit(tick, 4, *id, 0);
            }
        }
        self.slots.iter().any(|s| s.moving)
    }
    pub fn command(&self, id: EntityId, inputs: &Inputs) -> Option<InputState> {
        let Some(i) = self.slots.iter().position(|s| s.round.actor == id) else {
            // Uncontrolled bodies still integrate but never receive a player's input.
            return Some(InputState::default());
        };
        self.slots[i].moving.then_some(inputs[i])
    }
    pub fn fall(&mut self, id: EntityId) -> bool {
        let Some(slot) = self.slots.iter_mut().find(|s| s.round.actor == id) else {
            return false;
        };
        slot.fell = true;
        true
    }
    pub fn after(
        &mut self,
        world: &mut World,
        statics: &StaticColliders,
        arena: Option<f32>,
        signals: &mut crate::signals::Signals,
        tick: u64,
    ) {
        for s in &mut self.slots {
            if s.moving && s.round.after(world, statics, arena, s.fell) {
                signals.emit(tick, 4, s.round.actor, 0);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Collider, Engine, StaticShape};

    fn rules() -> Rules {
        Rules {
            countdown: 2,
            limit: 4,
            ordered: true,
            target: 0,
            spawns: vec![
                Spawn {
                    feet: Vec3::ZERO,
                    yaw: 0.,
                },
                Spawn {
                    feet: Vec3::X * 6.,
                    yaw: 0.,
                },
            ],
            zones: vec![Zone {
                center: Vec3::X * 12.,
                half: Vec3::ONE,
                points: 10,
                yaw: 0.,
            }],
        }
    }

    fn session() -> (Engine, EntityId) {
        let mut engine = Engine::new(Default::default());
        let id = engine.spawn_vehicle(Vec3::Y * 0.5, 0., Default::default());
        let mut c = Collider::sphere(1.2);
        c.planar = true;
        engine.world_mut().get_mut(id).unwrap().collider = Some(c);
        (engine, id)
    }

    #[test]
    fn roster_setup_is_atomic_and_uses_stable_ids() {
        let (mut game, id) = session();
        assert!(game.configure_round(id, rules()));
        let hash = game.state_hash();
        assert!(!game.configure_players(&[0, 1, 1]));
        assert_eq!(game.state_hash(), hash);
        assert!(game.configure_players(&[0, 1]));
        assert!(!game.configure_round(id, rules()));
        let mut board = [0; 22];
        assert!(game.standings(&mut board));
        assert_eq!((board[0], board[1], board[2]), (1, 0, 1));
        assert_eq!((board[11], board[12], board[13]), (2, 1, 1));
        assert!(!game.set_inputs(&[InputState::default()]));
        game.reset();
        assert_eq!(game.player_count(), 1);
    }

    #[test]
    fn simultaneous_respawn_releases_old_spots_and_rolls_back_if_blocked() {
        let (mut game, id) = session();
        assert!(game.configure_round(id, rules()));
        assert!(game.configure_players(&[0, 0]));
        game.step();
        game.step();
        let other = EntityId::from_bits(2);
        game.world_mut().get_mut(id).unwrap().transform.position.x = 6.;
        game.world_mut()
            .get_mut(other)
            .unwrap()
            .transform
            .position
            .x = 0.;
        let reset = InputState::with_actions(Vec2::ZERO, InputState::ACTION_RESPAWN);
        assert!(game.set_inputs(&[reset; 2]));
        game.step();
        assert_eq!(game.world().get(id).unwrap().transform.position.x, 0.);
        assert_eq!(game.world().get(other).unwrap().transform.position.x, 6.);
        game.set_inputs(&[InputState::default(); 2]);
        game.step();
        game.world_mut().get_mut(id).unwrap().transform.position.x = 9.;
        game.world_mut()
            .get_mut(other)
            .unwrap()
            .transform
            .position
            .x = -6.;
        game.add_static(StaticShape::Sphere {
            center: Vec3::ZERO,
            radius: 1.,
        });
        game.set_inputs(&[reset; 2]);
        game.step();
        assert_eq!(game.world().get(id).unwrap().transform.position.x, 9.);
        assert_eq!(game.world().get(other).unwrap().transform.position.x, -6.);
        let mut board = [0; 22];
        game.standings(&mut board);
        assert_eq!((board[3], board[14]), (4, 4));
        assert_eq!((board[8], board[19]), (0, 1));
    }

    #[test]
    fn occupied_spawns_are_rechecked_and_restart_recovers() {
        let (mut e, id) = session();
        let other = e
            .spawn_character(Vec3::ZERO, 0., Default::default())
            .unwrap();
        assert!(e.configure_round(id, rules()));
        assert_eq!(e.round_state().unwrap()[5], 1);
        e.step();
        e.step();
        e.add_static(StaticShape::Sphere {
            center: Vec3::X * 6.,
            radius: 1.,
        });
        e.set_input(InputState::with_actions(
            Vec2::ZERO,
            InputState::ACTION_RESPAWN,
        ));
        e.step();
        assert_eq!(e.round_state().unwrap()[0], Phase::Blocked as u32);
        e.world_mut().despawn(other);
        e.set_input(InputState::with_actions(
            Vec2::ZERO,
            InputState::ACTION_RESTART,
        ));
        e.step();
        assert_eq!(e.round_state().unwrap(), [0, 2, 0, 0, 0, 0, 0, 0]);
    }

    #[test]
    fn round_clock_and_snapshot_roundtrip() {
        let (mut e, id) = session();
        assert!(e.configure_round(id, rules()));
        e.start_recording(vec![], 3);
        for _ in 0..6 {
            e.step();
        }
        assert_eq!(e.round_state().unwrap(), [3, 0, 4, 0, 0, 0, 0, 0]);
        let replay = e.stop_recording().unwrap();
        assert_eq!(replay.rounds.len(), 2);
        assert_eq!(
            crate::Replay::from_bytes(&replay.to_bytes()).unwrap(),
            replay
        );
        e.reset();
        assert_eq!(e.round_state(), None);
    }

    #[test]
    fn invalid_rules_are_atomic() {
        let (mut e, id) = session();
        let before = e.state_hash();
        let mut invalid = rules();
        invalid.target = 100;
        assert!(!e.configure_round(id, invalid));
        assert_eq!(before, e.state_hash());
        let mut invalid = rules();
        invalid.zones[0].half.y = f32::NAN;
        assert!(!e.configure_round(id, invalid));
        assert_eq!(before, e.state_hash());
    }
}
