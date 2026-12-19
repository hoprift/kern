//! Optional perception and escort state. Stable indices define tie breaking.
use super::{
    Agent, Encounter, Engine, Field, Fnv1a, InputState, Mode, Navigation, Vec2, Vec3, Vec3Swizzles,
    Weapon,
};

#[derive(Clone, Debug)]
struct Sensor {
    facing: Vec2,
    cosine: f32,
    hearing: f32,
    group: u32,
    cue: u32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
enum Behavior {
    Wait,
    Follow,
    Flee,
    Cover,
    Safe,
    Down,
}
#[derive(Clone, Debug)]
struct Person {
    join: u32,
    allied: bool,
    position: Vec2,
    speed: f32,
    health: u32,
    facing: Vec2,
    mode: Behavior,
    waypoint: Vec2,
    replan: u32,
    hurt: u32,
    rethink: u32,
    refuge: Vec2,
    velocity: f32,
}
#[derive(Clone, Debug)]
pub(super) struct Squad {
    people: Vec<Person>,
    sensors: Vec<Sensor>,
    exit: Option<Vec2>,
    exit_rule: u32,
    leader: Option<Vec2>,
    forward: Vec2,
}
impl Squad {
    pub(super) fn hash(&self, h: &mut Fnv1a) {
        h.write_f32s(&self.forward.to_array());
        if let Some(pos) = self.leader {
            h.write_f32s(&pos.to_array())
        }
        for s in &self.sensors {
            h.write_f32s(&s.facing.to_array());
            h.write_u64(s.cue.into());
        }
        for p in &self.people {
            for v in [p.position, p.facing, p.waypoint, p.refuge] {
                h.write_f32s(&v.to_array())
            }
            h.write_f32s(&[p.velocity]);
            for v in [
                p.allied as u32,
                p.health,
                p.mode as u32,
                p.replan,
                p.hurt,
                p.rethink,
            ] {
                h.write_u64(v.into())
            }
        }
    }
    pub(super) fn sense(
        &mut self,
        agents: &[Agent],
        field: Field,
        player: Vec3,
        input: InputState,
    ) {
        let noise = if input.has(InputState::ACTION_ATTACK) {
            1.
        } else if input.has(InputState::ACTION_CROUCH) || input.move_axis.length_squared() < 0.01 {
            0.
        } else if input.has(InputState::ACTION_RUN) {
            0.7
        } else {
            0.25
        };
        for (sensor, a) in self.sensors.iter_mut().zip(agents) {
            let delta = player.xz() - a.pos;
            let d = field.point(a.pos).distance(player);
            sensor.cue = if a.health == 0 {
                0
            } else if d <= a.spec.sight
                && (d < 1.2 || sensor.facing.dot(delta.normalize_or_zero()) >= sensor.cosine)
                && field.visible(a.pos, player)
            {
                1
            } else if noise > 0. && d < sensor.hearing * noise {
                2
            } else {
                0
            };
        }
        // Only direct witnesses can alert nearby members of the same squad.
        for i in 0..agents.len() {
            let s = &self.sensors[i];
            if agents[i].health > 0
                && s.group != 0
                && s.cue == 0
                && self.sensors.iter().enumerate().any(|(j, other)| {
                    s.group == other.group
                        && matches!(other.cue, 1 | 2)
                        && agents[i].pos.distance(agents[j].pos) <= 20.
                })
            {
                self.sensors[i].cue = 3;
            }
        }
    }
    pub(super) fn cue(&self, i: usize) -> u32 {
        self.sensors[i].cue
    }
    pub(super) fn turn(&mut self, i: usize, delta: Vec2) {
        if let Some(dir) = delta.try_normalize() {
            self.sensors[i].facing = dir
        }
    }
    pub(super) fn move_people(
        &mut self,
        agents: &[Agent],
        field: Field,
        nav: &Navigation,
        player: Vec2,
        hz: u32,
        shield: bool,
    ) {
        if let Some(dir) = self.leader.and_then(|last| (player - last).try_normalize()) {
            self.forward = dir
        }
        self.leader = Some(player);
        let mut positions = [Vec2::ZERO; 12];
        for (pos, p) in positions.iter_mut().zip(&self.people) {
            *pos = if p.mode == Behavior::Safe {
                Vec2::splat(1000.)
            } else {
                p.position
            }
        }
        let count = self.people.len();
        for (i, p) in self.people.iter_mut().enumerate() {
            p.velocity = 0.;
            if !p.allied || matches!(p.mode, Behavior::Safe | Behavior::Down) {
                continue;
            }
            p.hurt = p.hurt.saturating_sub(1);
            p.rethink = p.rethink.saturating_sub(1);
            let start = p.position;
            let danger = agents
                .iter()
                .filter(|a| {
                    a.health > 0
                        && a.pos.distance(start) < 7.
                        && field.visible(a.pos, field.point(start))
                })
                .min_by(|a, b| {
                    a.pos
                        .distance_squared(start)
                        .total_cmp(&b.pos.distance_squared(start))
                });
            let goal = if let Some(enemy) = danger {
                if !shield
                    && p.hurt == 0
                    && enemy.mode == Mode::Recover
                    && enemy.timer == enemy.spec.weapon.cooldown
                    && enemy.pos.distance(start) <= enemy.spec.weapon.range
                {
                    p.health = p.health.saturating_sub(enemy.spec.weapon.damage);
                    p.hurt = hz;
                    if p.health == 0 {
                        p.mode = Behavior::Down;
                        continue;
                    }
                }
                if p.rethink == 0 || !matches!(p.mode, Behavior::Flee | Behavior::Cover) {
                    (p.refuge, p.mode) = refuge(field, start, enemy.pos, player);
                    p.rethink = hz / 3;
                }
                p.refuge
            } else if p.mode == Behavior::Cover && p.rethink > 0 {
                p.refuge
            } else {
                p.mode = Behavior::Follow;
                p.rethink = 0;
                // Stagger the group on open ground and fall back to the leader in narrow passages.
                let side = [-1.35, 1.35, 0.][i % 3];
                let trail = if i % 3 == 2 { 2.8 } else { 1.55 } + 2.7 * (i / 3) as f32;
                let slot = player - self.forward * trail + self.forward.perp() * side;
                let delta = player - start;
                if self.forward != Vec2::ZERO
                    && self.exit.is_none_or(|exit| exit.distance(player) > 5.)
                    && slot.abs().max_element() <= 79.
                    && field.free(player, slot)
                    && field.free(start, slot)
                {
                    slot
                } else if delta.length() <= 1.15 {
                    start
                } else {
                    player - delta.normalize() * 0.95
                }
            };
            let mut next =
                super::steering(start, goal, &mut p.waypoint, &mut p.replan, hz, nav, field);
            let stride = p.speed / hz as f32;
            next = start + (next - start).clamp_length_max(stride);
            let clear = |v: Vec2| {
                v.abs().max_element() <= 79.5
                    && field.free(start, v)
                    && positions[..count].iter().enumerate().all(|(j, q)| {
                        i == j || v.distance(*q) >= 0.78 || v.distance(*q) > start.distance(*q)
                    })
                    && agents.iter().all(|a| {
                        a.health == 0
                            || v.distance(a.pos) >= 0.8
                            || v.distance(a.pos) > start.distance(a.pos)
                    })
            };
            if !clear(next) {
                let side = (goal - start).normalize_or_zero().perp() * stride;
                next = [start + side, start - side]
                    .into_iter()
                    .find(|&v| clear(v))
                    .unwrap_or(start);
                p.replan = 0;
            }
            p.position = next;
            positions[i] = next;
            p.velocity = start.distance(next) * hz as f32;
            if let Some(dir) = (next - start).try_normalize() {
                p.facing = dir
            }
            if let Some(exit) = self.exit
                && danger.is_none()
                && player.distance(exit) <= 2.4
                && next.distance(exit) <= 3.2
                && field.free(next, exit)
            {
                positions[i] = Vec2::splat(1000.);
                p.mode = Behavior::Safe;
                p.velocity = 0.;
            }
        }
    }
}
fn refuge(field: Field, start: Vec2, threat: Vec2, leader: Vec2) -> (Vec2, Behavior) {
    let mut best = (start, Behavior::Flee);
    let mut score = f32::NEG_INFINITY;
    for dir in [
        Vec2::X,
        Vec2::Y,
        -Vec2::X,
        -Vec2::Y,
        Vec2::ONE,
        -Vec2::ONE,
        Vec2::new(1., -1.),
        Vec2::new(-1., 1.),
    ] {
        for distance in [2., 5.] {
            let p = start + dir.normalize() * distance;
            if p.abs().max_element() > 79. || !field.free(start, p) {
                continue;
            }
            let covered = !field.visible(threat, field.point(p));
            let value =
                p.distance(threat) - 0.45 * p.distance(leader) + if covered { 15. } else { 0. };
            if value > score {
                score = value;
                best = (
                    p,
                    if covered {
                        Behavior::Cover
                    } else {
                        Behavior::Flee
                    },
                )
            }
        }
    }
    best
}
impl Encounter {
    pub(in crate::engine::game) fn release(&mut self, bits: u32) {
        if let Some(s) = &mut self.squad {
            for p in &mut s.people {
                if !p.allied && p.join & bits != 0 {
                    p.allied = true;
                    p.mode = Behavior::Follow
                }
            }
        }
    }
    pub(in crate::engine::game) fn blocks_checkpoint(&self, index: usize) -> bool {
        self.squad
            .as_ref()
            .is_some_and(|s| s.exit_rule == index as u32 + 1)
            && self.blocked_exit()
    }
    pub(in crate::engine::game) fn blocked_exit(&self) -> bool {
        self.squad
            .as_ref()
            .is_some_and(|s| s.exit.is_some() && s.people.iter().any(|p| p.mode != Behavior::Safe))
    }
    pub(in crate::engine::game) fn lost_escort(&self) -> bool {
        self.squad
            .as_ref()
            .is_some_and(|s| s.exit.is_some() && s.people.iter().any(|p| p.health == 0))
    }
}
impl Engine {
    pub fn configure_npcs(&mut self, exit: u32, people: &[u32], senses: &[f32]) -> bool {
        let Some(g) = self.game.as_mut() else {
            return false;
        };
        if self.tick != 0
            || !self
                .world
                .get(g.actor)
                .is_some_and(|e| e.character.is_some())
            || self.recording.is_some()
            || self.playback.is_some()
            || people.len() > 48
            || !people.len().is_multiple_of(4)
            || g.combat.as_ref().is_some_and(|c| c.squad.is_some())
            || senses.len() != g.combat.as_ref().map_or(0, |c| 4 * c.agents.len())
            || self.ground.is_some() && g.walkable.is_empty()
        {
            return false;
        }
        let exit_point = if exit == 0 {
            None
        } else {
            let i = exit as usize - 1;
            let Some(r) = g.rules.get(i) else {
                return false;
            };
            let checkpoint = g.story.is_some() && r.outcome == 0 && r.event == 1;
            let finish = r.outcome == 1 && g.rules.iter().filter(|v| v.outcome == 1).count() == 1;
            if people.is_empty() || !(checkpoint || finish) {
                return false;
            }
            Some(r.center.xz())
        };
        let field = Field {
            walls: &self.statics,
            mask: &g.walkable,
        };
        let mut squad = Squad {
            people: Vec::new(),
            sensors: Vec::new(),
            exit: exit_point,
            exit_rule: exit,
            leader: None,
            forward: Vec2::ZERO,
        };
        for &[at, join, speed, health] in people.as_chunks::<4>().0 {
            let Some(r) = g.rules.get(at as usize) else {
                return false;
            };
            let pos = r.center.xz();
            if !field.free(pos, pos)
                || pos.abs().max_element() > 79.
                || !(100..=12000).contains(&speed)
                || health == 0
                || (join != u32::MAX && join as usize > g.rules.len())
                || exit != 0 && (join == exit || join == u32::MAX)
            {
                return false;
            }
            let allied = join == 0;
            squad.people.push(Person {
                join: if join == 0 || join == u32::MAX {
                    0
                } else {
                    1 << (join - 1)
                },
                allied,
                position: pos,
                speed: speed as f32 / 1000.,
                health,
                facing: Vec2::Y,
                mode: if allied {
                    Behavior::Follow
                } else {
                    Behavior::Wait
                },
                waypoint: pos,
                replan: 0,
                hurt: 0,
                rethink: 0,
                refuge: pos,
                velocity: 0.,
            });
        }
        for &[yaw, angle, hearing, group] in senses.as_chunks::<4>().0 {
            if !yaw.is_finite()
                || !(1. ..=360.).contains(&angle)
                || !(0. ..=60.).contains(&hearing)
                || !(0. ..=255.).contains(&group)
                || group.fract() != 0.
            {
                return false;
            }
            squad.sensors.push(Sensor {
                facing: Vec2::new(yaw.sin(), yaw.cos()),
                cosine: (angle.to_radians() / 2.).cos(),
                hearing,
                group: group as u32,
                cue: 0,
            });
        }
        let mut h = Fnv1a::new();
        h.write_u64(g.identity);
        h.write_u64(0x4e504301);
        h.write_u64(exit.into());
        for &v in people {
            h.write_u64(v.into())
        }
        h.write_f32s(senses);
        g.identity = h.finish();
        let hz = (1. / self.config.fixed_dt).round() as u32;
        let c = g.combat.get_or_insert_with(|| Encounter {
            weapon: Weapon {
                range: 1.,
                damage: 1,
                cooldown: 1,
            },
            clear: false,
            agents: Vec::new(),
            nav: field.grid(),
            mask: g.walkable.clone(),
            walls: self.statics.iter().len(),
            hz,
            reload: 0,
            target: 0,
            squad: None,
        });
        c.squad = Some(squad);
        true
    }
    pub fn npc_state(&self, out: &mut [f32]) -> bool {
        let Some(c) = self.game.as_ref().and_then(|g| g.combat.as_ref()) else {
            return false;
        };
        let Some(s) = &c.squad else { return false };
        if out.len() != s.people.len() * 8 + s.sensors.len() * 3 {
            return false;
        }
        let field = Field {
            walls: &self.statics,
            mask: &c.mask,
        };
        let (people, senses) = out.split_at_mut(s.people.len() * 8);
        for (row, p) in people.as_chunks_mut::<8>().0.iter_mut().zip(&s.people) {
            *row = [
                p.position.x,
                field.height(p.position).unwrap_or_default(),
                p.position.y,
                p.facing.x.atan2(p.facing.y),
                p.velocity,
                p.health as f32,
                p.mode as u32 as f32,
                p.allied as u8 as f32,
            ];
        }
        for (row, a) in senses.as_chunks_mut::<3>().0.iter_mut().zip(&s.sensors) {
            *row = [a.facing.x, a.facing.y, a.cue as f32]
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collision::{StaticColliders, StaticShape};
    #[test]
    fn prefers_reachable_cover_and_falls_back_to_retreat() {
        let mut walls = StaticColliders::default();
        let threat = Vec2::new(4., 0.);
        let start = Vec2::ZERO;
        let (p, mode) = refuge(
            Field {
                walls: &walls,
                mask: &[],
            },
            start,
            threat,
            start,
        );
        assert_eq!(mode, Behavior::Flee);
        assert!(p.distance(threat) > start.distance(threat));
        walls
            .add(StaticShape::Box {
                center: Vec3::new(2., 1., -2.),
                half: Vec3::new(0.35, 1., 1.),
                yaw: 0.,
            })
            .unwrap();
        let field = Field {
            walls: &walls,
            mask: &[],
        };
        let (p, mode) = refuge(field, start, threat, start);
        assert_eq!(mode, Behavior::Cover);
        assert!(field.free(start, p));
        assert!(!field.visible(threat, field.point(p)));
    }
}
