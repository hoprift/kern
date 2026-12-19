//! Ground agents in the flat game arena. Steering, attacks and timers run at fixed ticks.
use super::{Engine, Fnv1a, InputState, Vec3};
use crate::{collision::StaticColliders, navigation::Navigation};
use glam::{Vec2, Vec3Swizzles};

#[derive(Clone, Copy, Debug)]
pub struct Weapon {
    pub range: f32,
    pub damage: u32,
    pub cooldown: u32,
}
impl Weapon {
    fn valid(self) -> bool {
        (0.5..=40.).contains(&self.range) && self.damage > 0 && self.cooldown > 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collision::StaticShape;
    #[test]
    fn patrol_routes_around_cover_and_respects_clearance() {
        let mut walls = StaticColliders::default();
        let id = walls
            .add(StaticShape::Box {
                center: Vec3::Y,
                half: Vec3::new(1., 1., 0.2),
                yaw: 0.,
            })
            .unwrap();
        let nav = grid(&walls);
        let start = Vec2::new(0., 3.);
        let goal = -start;
        let weapon = Weapon {
            range: 2.,
            damage: 1,
            cooldown: 30,
        };
        let spec = EnemySpec {
            home: start,
            patrol: goal,
            speed: 3.,
            sight: 10.,
            health: 3,
            weapon,
            windup: 12,
            reward: 5,
        };
        let mut agent = Agent {
            spec,
            pos: start,
            last: start,
            waypoint: start,
            health: 3,
            mode: Mode::Patrol,
            outbound: true,
            memory: 0,
            timer: 0,
            replan: 0,
            flash: 0,
        };
        assert!(!clear(start, goal, 0., &walls));
        for _ in 0..300 {
            let from = agent.pos;
            agent.steer(goal, 1. / 60., 60, &nav, &walls);
            assert!(clear(from, agent.pos, 0.4, &walls));
        }
        assert!(agent.pos.distance(goal) < 0.05);
        walls.remove(id);
        assert!(clear(start, goal, 0.4, &walls));
    }
}
#[derive(Clone, Copy, Debug)]
pub struct EnemySpec {
    pub home: Vec2,
    pub patrol: Vec2,
    pub speed: f32,
    pub sight: f32,
    pub health: u32,
    pub weapon: Weapon,
    pub windup: u32,
    pub reward: u32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
enum Mode {
    Guard,
    Patrol,
    Chase,
    Search,
    Return,
    Windup,
    Recover,
    Down,
    Miss,
}
#[derive(Clone, Debug)]
struct Agent {
    spec: EnemySpec,
    pos: Vec2,
    last: Vec2,
    waypoint: Vec2,
    health: u32,
    mode: Mode,
    outbound: bool,
    memory: u32,
    timer: u32,
    replan: u32,
    flash: u32,
}
#[derive(Clone, Debug)]
pub(super) struct Encounter {
    weapon: Weapon,
    clear: bool,
    agents: Vec<Agent>,
    nav: Navigation,
    walls: usize,
    hz: u32,
    reload: u32,
    target: u32,
}

// Segment versus expanded boxes. Movement needs clearance, sight uses the center line.
fn clear(a: Vec2, b: Vec2, r: f32, walls: &StaticColliders) -> bool {
    walls.iter().all(|w| {
        let bounds = w.bounds;
        if bounds.max.y <= 0.05 || bounds.min.y > 1.5 {
            return true;
        }
        let min = bounds.min.xz() - Vec2::splat(r);
        let max = bounds.max.xz() + Vec2::splat(r);
        let d = b - a;
        let (mut lo, mut hi) = (0f32, 1f32);
        for k in 0..2 {
            if d[k].abs() < 1e-6 {
                if a[k] < min[k] || a[k] > max[k] {
                    return true;
                }
            } else {
                let u = (min[k] - a[k]) / d[k];
                let v = (max[k] - a[k]) / d[k];
                lo = lo.max(u.min(v));
                hi = hi.min(u.max(v));
            }
        }
        lo > hi
    })
}
fn grid(walls: &StaticColliders) -> Navigation {
    Navigation::sample(Vec3::ZERO, 79, 1., |p| {
        clear(p.xz(), p.xz(), 0.4, walls).then_some(p)
    })
}
fn ground(p: Vec2) -> Vec3 {
    Vec3::new(p.x, 0., p.y)
}
impl Agent {
    fn steer(&mut self, goal: Vec2, dt: f32, hz: u32, nav: &Navigation, walls: &StaticColliders) {
        if clear(self.pos, goal, 0.4, walls) {
            self.waypoint = goal;
            self.replan = 0;
        } else if self.replan == 0 {
            let path = nav.path(ground(self.pos), Some(ground(goal)), &[]);
            self.waypoint = path
                .iter()
                .rev()
                .map(|p| p.xz())
                .find(|&p| clear(self.pos, p, 0.4, walls))
                .unwrap_or(self.pos);
            self.replan = hz / 4;
        } else {
            self.replan -= 1
        }
        let next = self.pos + (self.waypoint - self.pos).clamp_length_max(self.spec.speed * dt);
        if clear(self.pos, next, 0.4, walls) {
            self.pos = next.clamp(Vec2::splat(-79.5), Vec2::splat(79.5))
        }
    }
}

impl Encounter {
    pub(super) fn locked(&self) -> bool {
        self.clear && self.agents.iter().any(|a| a.health > 0)
    }
    pub(super) fn hash(&self, h: &mut Fnv1a) {
        h.write_u64(0x434f4d42);
        h.write_f32s(&[self.weapon.range]);
        for v in [
            self.weapon.damage,
            self.weapon.cooldown,
            self.clear.into(),
            self.hz,
            self.reload,
            self.target,
            self.walls as u32,
        ] {
            h.write_u64(v.into())
        }
        for a in &self.agents {
            let e = a.spec;
            for p in [e.home, e.patrol, a.pos, a.last, a.waypoint] {
                h.write_f32s(&p.to_array())
            }
            h.write_f32s(&[e.speed, e.sight, e.weapon.range]);
            for v in [
                e.health,
                e.weapon.damage,
                e.weapon.cooldown,
                e.windup,
                e.reward,
                a.health,
                a.mode as u32,
                a.outbound.into(),
                a.memory,
                a.timer,
                a.replan,
                a.flash,
            ] {
                h.write_u64(v.into())
            }
        }
    }
    pub(super) fn step(
        &mut self,
        player: Vec3,
        input: InputState,
        walls: &StaticColliders,
        s: &mut [u32; 9],
    ) {
        if self.walls != walls.iter().len() {
            self.nav = grid(walls);
            self.walls = walls.iter().len();
            for a in &mut self.agents {
                a.replan = 0
            }
        }
        let p = player.xz();
        let distance = |a: &Agent| ground(a.pos).distance(player);
        self.reload = self.reload.saturating_sub(1);
        for a in &mut self.agents {
            a.flash = a.flash.saturating_sub(1)
        }
        if self.reload == 0
            && input.has(InputState::ACTION_ATTACK)
            && let Some((i, a)) = self
                .agents
                .iter_mut()
                .enumerate()
                .filter(|(_, a)| {
                    a.health > 0 && distance(a) <= self.weapon.range && clear(a.pos, p, 0., walls)
                })
                .min_by(|(_, a), (_, b)| distance(a).total_cmp(&distance(b)))
        {
            a.health = a.health.saturating_sub(self.weapon.damage);
            self.reload = self.weapon.cooldown;
            self.target = i as u32 + 1;
            a.flash = (self.hz / 8).max(1);
            if a.health == 0 {
                a.mode = Mode::Down;
                a.timer = 0;
                s[3] = s[3].saturating_add(a.spec.reward)
            }
        }
        for i in 0..self.agents.len() {
            let a = &mut self.agents[i];
            if a.health == 0 {
                continue;
            }
            let e = a.spec;
            let dist = distance(a);
            let visible = dist <= e.sight && clear(a.pos, p, 0., walls);
            if visible {
                a.last = p;
                a.memory = self.hz * 2
            } else {
                a.memory = a.memory.saturating_sub(1)
            }
            let close = visible && dist <= e.weapon.range;
            if a.timer > 0 {
                a.timer -= 1;
                if a.timer == 0 && a.mode == Mode::Windup {
                    if close {
                        s[2] = s[2].saturating_sub(e.weapon.damage)
                    }
                    a.mode = if close { Mode::Recover } else { Mode::Miss };
                    a.timer = e.weapon.cooldown;
                }
                continue;
            }
            if close {
                a.mode = Mode::Windup;
                a.timer = e.windup;
                continue;
            }
            let goal = if visible {
                a.mode = Mode::Chase;
                p
            } else if a.memory > 0 {
                a.mode = Mode::Search;
                a.last
            } else if a.mode != Mode::Patrol && a.pos.distance(e.home) > 0.1 {
                a.mode = Mode::Return;
                e.home
            } else if e.patrol != e.home {
                a.mode = Mode::Patrol;
                if a.pos.distance(if a.outbound { e.patrol } else { e.home }) < 0.1 {
                    a.outbound = !a.outbound
                }
                if a.outbound { e.patrol } else { e.home }
            } else {
                a.mode = Mode::Guard;
                continue;
            };
            let before = a.pos;
            a.steer(goal, 1. / self.hz as f32, self.hz, &self.nav, walls);
            let next = a.pos;
            if self.agents.iter().enumerate().any(|(j, b)| {
                j != i
                    && b.health > 0
                    && next.distance(b.pos) < 0.85
                    && next.distance(b.pos) < before.distance(b.pos)
            }) {
                self.agents[i].pos = before;
            }
        }
    }
}

impl Engine {
    pub fn configure_combat(
        &mut self,
        weapon: Weapon,
        clear_goal: bool,
        specs: &[EnemySpec],
    ) -> bool {
        let Some(g) = self.game.as_mut() else {
            return false;
        };
        if self.tick != 0
            || self.recording.is_some()
            || self.playback.is_some()
            || g.combat.is_some()
            || !weapon.valid()
            || specs.is_empty()
            || specs.len() > 12
            || !self
                .world
                .get(g.actor)
                .is_some_and(|e| e.character.is_some())
        {
            return false;
        }
        let mut agents = Vec::new();
        for &e in specs {
            if !(0.1..=12.).contains(&e.speed)
                || !(e.weapon.range..=60.).contains(&e.sight)
                || !e.weapon.valid()
                || e.health == 0
                || e.windup == 0
                || [e.home, e.patrol].iter().any(|&p| {
                    !p.is_finite()
                        || p.abs().max_element() > 79.
                        || !clear(p, p, 0.4, &self.statics)
                })
            {
                return false;
            }
            agents.push(Agent {
                spec: e,
                pos: e.home,
                last: e.home,
                waypoint: e.home,
                health: e.health,
                mode: Mode::Guard,
                outbound: true,
                memory: 0,
                timer: 0,
                replan: 0,
                flash: 0,
            });
        }
        g.combat = Some(Encounter {
            weapon,
            clear: clear_goal,
            agents,
            nav: grid(&self.statics),
            walls: self.statics.iter().len(),
            hz: (1. / self.config.fixed_dt).round().clamp(1., 1000.) as u32,
            reload: 0,
            target: 0,
        });
        true
    }
    pub fn combat_state(&self, out: &mut [f32]) -> bool {
        let Some(c) = self.game.as_ref().and_then(|g| g.combat.as_ref()) else {
            return false;
        };
        if out.len() != 2 + 6 * c.agents.len() {
            return false;
        }
        out[0] = c.reload as f32;
        out[1] = c.target as f32;
        for (row, a) in out[2..].as_chunks_mut::<6>().0.iter_mut().zip(&c.agents) {
            *row = [
                a.pos.x,
                a.pos.y,
                a.health as f32,
                a.mode as u32 as f32,
                a.timer as f32,
                a.flash as f32,
            ]
        }
        true
    }
}
