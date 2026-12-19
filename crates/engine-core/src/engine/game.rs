//! Single-player trigger programs. Stable rule indices double as progress bits.
use super::{ColliderId, Engine, EntityId, Fnv1a, InputState, Vec3};
mod combat;
mod kit;
mod progression;
mod story;
pub use combat::{EnemySpec, Weapon};

#[derive(Clone, Debug)]
pub struct GameRule {
    pub center: Vec3,
    pub half: Vec3,
    pub event: u32, // enter, use, exit
    pub once: bool,
    pub requires: u32,
    pub min_score: u32,
    pub cost: u32,
    pub health: i32,
    pub points: u32,
    pub grant: u32,
    pub door: Option<ColliderId>,
    pub respawn: bool,
    pub outcome: u32, // continue, win, lose
}

#[derive(Clone, Debug)]
pub(super) struct Game {
    actor: EntityId,
    limit: u32,
    max_health: u32,
    rules: Vec<GameRule>,
    identity: u64,
    // Optional (any prior trigger, minimum health) pairs, one per rule.
    conditions: Vec<u32>,
    // Output only. Unlike the progress mask this includes repeat activations.
    activated: u32,
    pressed: bool,
    combat: Option<combat::Encounter>,
    kit: Option<kit::Kit>,
    story: Option<story::Story>,
    props: Vec<Option<(usize, bool, crate::collision::StaticShape)>>,
    walkable: Vec<u8>,
    // outcome, elapsed, health, points, resource, fired, inside, usable, last fired
    state: [u32; 9],
}

impl Game {
    pub(super) fn ended(&self) -> bool {
        self.state[0] != 0
    }
    pub(super) fn hash(&self, h: &mut Fnv1a) {
        h.write_u64(self.identity);
        if let Some(c) = &self.combat {
            c.hash(h)
        }
        if let Some(k) = &self.kit {
            k.hash(h)
        }
        if let Some(flow) = &self.story {
            flow.hash(h)
        }
        h.write_u64(self.pressed.into());
        for v in self.state {
            h.write_u64(v.into());
        }
    }
    fn advance(
        &mut self,
        pos: Vec3,
        input: InputState,
        statics: &mut super::StaticColliders,
    ) -> bool {
        self.activated = 0;
        let pressed = input.has(InputState::ACTION_USE);
        let mut use_edge = pressed && !self.pressed;
        self.pressed = pressed;
        let s = &mut self.state;
        s[1] += 1;
        s[7] = 0;
        let mut respawn = false;
        let locked_before = self.combat.as_ref().is_some_and(|c| c.locked());
        if let Some(c) = &mut self.combat {
            c.step(
                pos,
                input,
                statics,
                s,
                self.kit.as_mut(),
                self.story.as_ref(),
            );
            if s[2] == 0 || c.lost_escort() {
                s[0] = 2;
                return false;
            }
        }
        if let Some(k) = &self.kit {
            if k.mode == kit::STEALTH && k.detected() {
                s[0] = 2;
                return false;
            }
            if self.story.as_ref().is_some_and(|f| f.profile() == 3) && k.base == 0 {
                s[0] = 2;
                return false;
            }
            if k.endless() {
                if k.base == 0 {
                    s[0] = 2
                } else if k.mode == kit::SURVIVAL && s[1] >= self.limit
                    || k.mode != kit::SURVIVAL && self.combat.as_ref().is_some_and(|c| c.defeated())
                {
                    s[0] = 1
                } else if s[1] >= self.limit {
                    s[0] = 3
                }
                return false;
            }
        }
        let locked = self.combat.as_ref().is_some_and(|c| c.locked());
        for (i, r) in self.rules.iter().enumerate() {
            let bit = 1u32 << i;
            if self.story.as_ref().is_some_and(|flow| !flow.enabled(bit)) {
                s[6] &= !bit;
                continue;
            }
            let was = s[6] & bit != 0;
            let inside = (pos - r.center).abs().cmple(r.half).all();
            if inside {
                s[6] |= bit;
            } else {
                s[6] &= !bit;
            }
            if let Some(pair) = self.conditions.get(i * 2..i * 2 + 2)
                && ((pair[0] != 0 && s[5] & pair[0] == 0) || s[2] < pair[1])
            {
                continue;
            }
            if r.once && s[5] & bit != 0
                || s[5] & r.requires != r.requires
                || s[3] < r.min_score
                || s[4] < r.cost
                || (r.outcome == 1 && locked)
                || (self.story.is_some()
                    && self.combat.as_ref().is_some_and(|c| c.blocks_checkpoint(i)))
            {
                continue;
            }
            let fire = match r.event {
                0 => inside && (!was || (locked_before && r.outcome == 1)),
                1 => {
                    if !inside {
                        continue;
                    }
                    if !use_edge {
                        s[7] |= bit;
                        continue;
                    }
                    use_edge = false;
                    true
                }
                _ => was && !inside,
            };
            if !fire {
                continue;
            }
            if let Some(Some((slot, hidden, shape))) = self.props.get(i) {
                if !hidden {
                    let bounds = shape.bounds();
                    if (pos + Vec3::Y * 0.9)
                        .cmpge(bounds.min - Vec3::new(0.35, 0.9, 0.35))
                        .all()
                        && (pos + Vec3::Y * 0.9)
                            .cmple(bounds.max + Vec3::new(0.35, 0.9, 0.35))
                            .all()
                    {
                        continue;
                    }
                }
                statics.set_prop(*slot, shape, *hidden);
                if let Some(c) = &mut self.combat {
                    c.invalidate()
                }
            }
            if let Some(c) = &mut self.combat {
                c.release(bit)
            }
            self.activated |= bit;
            s[5] |= bit;
            s[8] = i as u32 + 1;
            s[2] = s[2].saturating_add_signed(r.health).min(self.max_health);
            s[3] = s[3].saturating_add(r.points);
            s[4] = (s[4] - r.cost).saturating_add(r.grant);
            if let Some(id) = r.door {
                statics.remove(id);
            }
            s[0] = if s[2] == 0 { 2 } else { r.outcome };
            if s[0] != 0 {
                break;
            }
            if r.respawn {
                respawn = true;
                s[6] = 0;
                break;
            }
        }
        if s[0] == 0
            && let Some(flow) = &mut self.story
        {
            let stage = flow.packet()[0];
            flow.advance(
                self.activated,
                input,
                self.kit.as_ref().map_or(0, |k| k.kills),
                s,
                self.max_health,
            );
            if stage != flow.packet()[0]
                && flow.profile() == 3
                && let Some(k) = &mut self.kit
            {
                k.anchor = if self.activated != 0 {
                    self.rules[s[8] as usize - 1].center
                } else {
                    pos
                };
            }
        }
        if s[0] == 0 && s[1] >= self.limit {
            s[0] = 3
        }
        respawn
    }
}

impl Engine {
    pub fn configure_game(
        &mut self,
        actor: EntityId,
        limit: u32,
        health: u32,
        rules: Vec<GameRule>,
    ) -> bool {
        self.configure_program(actor, limit, health, rules, &[])
    }

    pub fn story_state(&self) -> Option<&[u32]> {
        Some(self.game.as_ref()?.story.as_ref()?.packet())
    }

    pub fn configure_program(
        &mut self,
        actor: EntityId,
        limit: u32,
        health: u32,
        rules: Vec<GameRule>,
        program: &[u32],
    ) -> bool {
        if self.tick != 0
            || self.game.is_some()
            || self.round.is_some()
            || self.explore.is_some()
            || self.playback.is_some()
            || self.recording.is_some()
            || limit == 0
            || health == 0
            || rules.is_empty()
            || rules.len() > 32
            || (program.is_empty() && !rules.iter().any(|r| r.outcome == 1))
            || !self
                .world
                .get(actor)
                .is_some_and(|e| e.character.is_some() || e.vehicle.is_some())
        {
            return false;
        }
        let mut h = Fnv1a::new();
        h.write_u64(0x47414d4501);
        for n in [actor.to_bits(), limit, health] {
            h.write_u64(n.into())
        }
        let valid = u32::MAX >> (32 - rules.len());
        for (i, r) in rules.iter().enumerate() {
            if !r.center.is_finite()
                || !r.half.is_finite()
                || r.half.min_element() <= 0.0
                || r.event > 2
                || r.outcome > 2
                || r.requires & !valid != 0
                || r.requires & (1 << i) != 0
                || r.door.is_some_and(|id| {
                    !r.once || self.ground.is_some() || !self.statics.iter().any(|s| s.id == id)
                })
            {
                return false;
            }
            h.write_f32s(&r.center.to_array());
            h.write_f32s(&r.half.to_array());
            for n in [
                r.event,
                r.once.into(),
                r.requires,
                r.min_score,
                r.cost,
                r.health as u32,
                r.points,
                r.grant,
                r.door.map_or(0, ColliderId::to_bits),
                r.respawn.into(),
                r.outcome,
            ] {
                h.write_u64(n.into())
            }
        }
        let story = if program.is_empty() {
            None
        } else {
            let Some(flow) = story::Story::parse(program, valid) else {
                return false;
            };
            h.write_u64(0x53544f52);
            for &word in program {
                h.write_u64(word.into())
            }
            Some(flow)
        };
        self.game = Some(Game {
            story,
            actor,
            limit,
            max_health: health,
            rules,
            identity: h.finish(),
            conditions: Vec::new(),
            activated: 0,
            pressed: false,
            combat: None,
            kit: None,
            props: Vec::new(),
            walkable: Vec::new(),
            state: [0, 0, health, 0, 0, 0, 0, 0, 0],
        });
        true
    }
    /// One signed 1-based solid index per rule. Positive hides, negative restores.
    pub fn bind_mission(&mut self, slots: &[i32], walkable: &[u8]) -> bool {
        let Some(g) = self.game.as_mut() else {
            return false;
        };
        if self.tick != 0
            || self.recording.is_some()
            || self.playback.is_some()
            || self.ground.is_none()
            || slots.len() != g.rules.len()
            || !g.props.is_empty()
            || g.combat.is_some()
        {
            return false;
        }
        if !walkable.is_empty() {
            let Some(t) = self.statics.terrain() else {
                return false;
            };
            let (nx, nz, _, _) = t.dims();
            if walkable.len() != nx as usize * nz as usize {
                return false;
            }
        }
        let mut props = Vec::new();
        let mut hash = Fnv1a::new();
        hash.write_u64(g.identity);
        for (&slot, r) in slots.iter().zip(&g.rules) {
            hash.write_u64(slot as u64);
            if slot == 0 {
                props.push(None);
                continue;
            }
            let i = slot.unsigned_abs() as usize - 1;
            let Some(s) = self.statics.iter().nth(i) else {
                return false;
            };
            if !r.once || !matches!(s.shape, crate::collision::StaticShape::Box { .. }) {
                return false;
            }
            props.push(Some((i, slot > 0, s.shape.clone())));
        }
        for b in walkable {
            hash.write_u64((*b).into())
        }
        g.props = props;
        g.walkable = walkable.to_vec();
        g.identity = hash.finish();
        true
    }

    pub fn configure_conditions(&mut self, words: &[u32]) -> bool {
        let Some(g) = self.game.as_mut() else {
            return false;
        };
        if self.tick != 0
            || self.recording.is_some()
            || self.playback.is_some()
            || !g.conditions.is_empty()
            || words.len() != 2 * g.rules.len()
            || words
                .as_chunks::<2>()
                .0
                .iter()
                .enumerate()
                .any(|(i, p)| p[0] >> i != 0 || p[1] > g.max_health)
        {
            return false;
        }
        let mut h = Fnv1a::new();
        h.write_u64(g.identity);
        for &value in words {
            h.write_u64(value.into());
        }
        g.identity = h.finish();
        g.conditions.extend_from_slice(words);
        true
    }

    pub fn game_activations(&self) -> u32 {
        self.game.as_ref().map_or(0, |g| g.activated)
    }

    pub fn game_state(&self) -> Option<[u32; 9]> {
        Some(self.game.as_ref()?.state)
    }
    pub(super) fn advance_game(&mut self, input: InputState) {
        let Some(g) = &mut self.game else { return };
        let id = g.actor;
        let Some(actor) = self.world.get_mut(id) else {
            g.state[0] = 2;
            return;
        };
        if !g.advance(actor.transform.position, input, &mut self.statics) {
            return;
        }
        if let Some((pos, yaw)) = actor.car_spawn
            && let Some(car) = actor.vehicle.as_mut()
        {
            car.reset(yaw);
            actor.transform.position = pos;
            actor.transform.rotation = car.rotation();
            actor.previous_transform = actor.transform;
            actor.velocity = Default::default();
        } else {
            self.respawn_character(id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{EngineConfig, VehicleParams};
    #[test]
    fn use_requires_a_new_press_and_exit_spends_the_reward() {
        let mut engine = Engine::new(EngineConfig::default());
        let actor = engine.spawn_vehicle(Vec3::ZERO, 0., VehicleParams::default());
        let reward = GameRule {
            center: Vec3::ZERO,
            half: Vec3::splat(2.),
            event: 1,
            once: false,
            requires: 0,
            min_score: 0,
            cost: 0,
            health: -1,
            points: 5,
            grant: 1,
            door: None,
            respawn: false,
            outcome: 0,
        };
        let goal = GameRule {
            event: 2,
            requires: 1,
            min_score: 10,
            cost: 2,
            health: 10,
            points: 0,
            grant: 0,
            outcome: 1,
            ..reward.clone()
        };
        assert!(!engine.configure_game(actor, 0, 3, vec![goal.clone()]));
        assert!(engine.configure_game(actor, 60, 3, vec![reward, goal]));
        assert!(!engine.configure_conditions(&[0, 0, 2, 1]));
        assert!(!engine.configure_conditions(&[0, 0, 1, 4]));
        assert!(engine.configure_conditions(&[0, 0, 1, 1]));
        let press = InputState::with_actions(glam::Vec2::ZERO, InputState::ACTION_USE);
        engine.set_input(press);
        engine.step();
        assert_eq!(engine.game_activations(), 1);
        engine.step();
        assert_eq!(engine.game_activations(), 0);
        assert_eq!(&engine.game_state().unwrap()[2..5], &[2, 5, 1]);
        engine.set_input(InputState::default());
        engine.step();
        engine.set_input(press);
        engine.step();
        assert_eq!(engine.game_activations(), 1);
        engine.world.get_mut(actor).unwrap().transform.position.x = 5.;
        engine.step();
        assert_eq!(&engine.game_state().unwrap()[..5], &[1, 5, 3, 10, 0]);
        engine.reset();
        assert!(engine.game_state().is_none());
    }
}
