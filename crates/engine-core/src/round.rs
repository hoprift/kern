//! Single-participant, tick-based rounds. The UI only reads the results.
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

#[derive(Debug)]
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

#[derive(Debug)]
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
            Shape::Aabb { half } => half.x.hypot(half.z),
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
        for other in world.iter().filter(|e| e.id() != self.actor) {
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
        for (index, &s) in self.rules.spawns.iter().enumerate() {
            let Some(pos) = self.candidate(world, statics, arena, s) else {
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
            self.place(world, statics, arena);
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
            self.place(world, statics, arena);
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
    pub(crate) fn actor(&self) -> EntityId {
        self.actor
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
