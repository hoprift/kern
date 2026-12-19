//! Ground agents in the game arena and on Forma terrain. Steering, attacks and timers run at fixed ticks.
mod squad;
use super::kit::{DEFENSE, Kit, STEALTH, SURVIVAL};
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
        let field = Field {
            walls: &walls,
            mask: &[],
        };
        let nav = field.grid();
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
            agent.steer(goal, 1. / 60., 60, &nav, field);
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
    mask: Vec<u8>,
    squad: Option<squad::Squad>,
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
#[derive(Clone, Copy)]
struct Field<'a> {
    walls: &'a StaticColliders,
    mask: &'a [u8],
}
impl Field<'_> {
    fn height(self, p: Vec2) -> Option<f32> {
        if self.mask.is_empty() {
            return Some(0.);
        }
        let t = self.walls.terrain()?;
        if !t.inside(p.x, p.y) || t.is_hole(p.x, p.y) {
            return None;
        }
        let (nx, _, cell, origin) = t.dims();
        let uv = ((p - origin) / cell).round();
        let i = uv.y as usize * nx as usize + uv.x as usize;
        if *self.mask.get(i)? == 0 {
            return None;
        }
        Some(t.height_at(p.x, p.y))
    }
    fn point(self, p: Vec2) -> Vec3 {
        ground(p) + Vec3::Y * self.height(p).unwrap_or_default()
    }
    fn visible(self, a: Vec2, b: Vec3) -> bool {
        if self.mask.is_empty() {
            return clear(a, b.xz(), 0., self.walls);
        }
        let eye = self.point(a) + Vec3::Y * 1.1;
        let delta = b + Vec3::Y * 1.1 - eye;
        delta.length() < 0.01
            || self
                .walls
                .raycast(eye, delta.normalize(), delta.length())
                .is_none()
    }
    fn free(self, a: Vec2, b: Vec2) -> bool {
        if self.mask.is_empty() {
            return clear(a, b, 0.4, self.walls);
        }
        let steps = (a.distance(b) / 0.25).ceil().max(1.) as usize;
        let mut last = None;
        for i in 0..=steps {
            let p = a.lerp(b, i as f32 / steps as f32);
            let Some(y) = self.height(p) else {
                return false;
            };
            if last.is_some_and(|h: f32| (y - h).abs() > 0.3) {
                return false;
            }
            last = Some(y);
            if self.walls.iter().any(|w| {
                let bb = w.bounds;
                bb.max.y > y + 0.05
                    && bb.min.y < y + 1.6
                    && p.cmpge(bb.min.xz() - Vec2::splat(0.4)).all()
                    && p.cmple(bb.max.xz() + Vec2::splat(0.4)).all()
            }) {
                return false;
            }
        }
        true
    }
    fn grid(self) -> Navigation {
        Navigation::sample(Vec3::ZERO, 79, 1., |p| {
            self.free(p.xz(), p.xz()).then(|| self.point(p.xz()))
        })
    }
}
fn ground(p: Vec2) -> Vec3 {
    Vec3::new(p.x, 0., p.y)
}
fn steering(
    pos: Vec2,
    goal: Vec2,
    waypoint: &mut Vec2,
    replan: &mut u32,
    hz: u32,
    nav: &Navigation,
    field: Field<'_>,
) -> Vec2 {
    if field.free(pos, goal) {
        *waypoint = goal;
        *replan = 0;
    } else if *replan == 0 {
        let path = nav.path(field.point(pos), Some(field.point(goal)), &[]);
        *waypoint = path
            .iter()
            .rev()
            .map(|p| p.xz())
            .find(|&p| field.free(pos, p))
            .unwrap_or(pos);
        *replan = hz / 4;
    } else {
        *replan -= 1
    }

    *waypoint
}
impl Agent {
    fn steer(&mut self, goal: Vec2, dt: f32, hz: u32, nav: &Navigation, field: Field<'_>) {
        steering(
            self.pos,
            goal,
            &mut self.waypoint,
            &mut self.replan,
            hz,
            nav,
            field,
        );
        let next = self.pos + (self.waypoint - self.pos).clamp_length_max(self.spec.speed * dt);
        if field.free(self.pos, next) {
            self.pos = next.clamp(Vec2::splat(-79.5), Vec2::splat(79.5))
        }
    }
}

impl Encounter {
    pub(super) fn invalidate(&mut self) {
        self.walls = usize::MAX
    }
    pub(super) fn defeated(&self) -> bool {
        self.agents.iter().all(|a| a.health == 0)
    }
    pub(super) fn locked(&self) -> bool {
        self.blocked_exit() || self.clear && self.agents.iter().any(|a| a.health > 0)
    }
    pub(super) fn hash(&self, h: &mut Fnv1a) {
        if let Some(s) = &self.squad {
            s.hash(h)
        }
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
        mut kit: Option<&mut Kit>,
        story: Option<&super::story::Story>,
    ) {
        let profile = story.map_or(0, |f| f.profile());

        let shield = story.is_some_and(|f| f.packet()[2] > 0);
        let power = story.is_some_and(|f| f.packet()[3] > 0);
        let field = Field {
            walls,
            mask: &self.mask,
        };
        if self.walls != walls.iter().len() {
            self.nav = field.grid();
            self.walls = walls.iter().len();
            for a in &mut self.agents {
                a.replan = 0
            }
        }
        if profile == 1 {
            if let Some(s) = &mut self.squad {
                s.move_people(&[], field, &self.nav, player.xz(), self.hz, true)
            }
            return;
        }
        if let Some(s) = &mut self.squad {
            s.sense(&self.agents, field, player, input);
        }
        let distance = |a: &Agent| field.point(a.pos).distance(player);
        self.reload = self.reload.saturating_sub(1);
        for a in &mut self.agents {
            a.flash = a.flash.saturating_sub(1)
        }
        let mut weapon = self.weapon;
        let mut can_attack = true;
        let mut target = player;
        let mut rally = profile >= 2;
        let mut stealth = false;
        let mut dodge = false;
        if let Some(k) = kit.as_deref_mut() {
            dodge = k.roll > 0;
            stealth = k.mode == STEALTH;
            let seen = self.agents.iter().enumerate().any(|(i, a)| {
                self.squad.as_ref().map_or_else(
                    || a.health > 0 && distance(a) <= a.spec.sight && field.visible(a.pos, player),
                    |s| s.cue(i) == 1,
                )
            });
            rally = profile >= 2 || k.endless() || seen && !stealth && self.squad.is_none();
            if k.mode == DEFENSE || profile == 3 {
                target = k.anchor
            }
            if stealth {
                let quiet =
                    input.has(InputState::ACTION_CROUCH) && !input.has(InputState::ACTION_ATTACK);
                let noticed = if quiet {
                    self.agents
                        .iter()
                        .any(|a| a.health > 0 && distance(a) < 2.5 && field.visible(a.pos, player))
                } else {
                    seen
                };
                k.alert = if noticed {
                    k.alert.saturating_add(if quiet { 1 } else { 5 })
                } else {
                    k.alert.saturating_sub(3)
                };
                if input.has(InputState::ACTION_ATTACK) {
                    k.alert = self.hz * 4
                }
            }
            can_attack = !stealth && !dodge && (k.melee || k.magazine > 0 && k.loading == 0);
            if k.melee {
                weapon = Weapon {
                    range: 2.6,
                    damage: if k.kills > 0 { 100 } else { 60 },
                    cooldown: (self.hz / 2).max(1),
                }
            }
            if k.boost > 0 {
                weapon.damage = weapon.damage.saturating_mul(2)
            }
        }
        let (upgrade, armor) = story.map_or((0, 0), |flow| flow.gear());
        weapon.damage = weapon
            .damage
            .saturating_add(weapon.damage.saturating_mul(upgrade) / 4);
        if power {
            weapon.damage = weapon.damage.saturating_mul(2)
        }
        if can_attack
            && self.reload == 0
            && input.has(InputState::ACTION_ATTACK)
            && let Some((i, a)) = self
                .agents
                .iter_mut()
                .enumerate()
                .filter(|(_, a)| {
                    a.health > 0 && distance(a) <= weapon.range && field.visible(a.pos, player)
                })
                .min_by(|(_, a), (_, b)| distance(a).total_cmp(&distance(b)))
        {
            a.health = a.health.saturating_sub(weapon.damage);
            if let Some(k) = kit.as_deref_mut() {
                if !k.melee {
                    k.magazine -= 1
                }
                if a.health == 0 {
                    k.kills += 1
                }
            }
            self.reload = weapon.cooldown;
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
            let dist = field.point(a.pos).distance(target);
            let cue = self.squad.as_ref().map_or(0, |s| s.cue(i));
            let visible = !stealth
                && dist <= e.sight
                && field.visible(a.pos, target)
                && (self.squad.is_none() || cue == 1 || rally);
            if visible || cue > 1 && !stealth {
                if let Some(s) = &mut self.squad {
                    s.turn(i, target.xz() - a.pos)
                }
                a.last = target.xz();
                a.memory = self.hz * 2
            } else {
                a.memory = a.memory.saturating_sub(1)
            }
            let close = visible && dist <= e.weapon.range;
            if a.timer > 0 {
                a.timer -= 1;
                if a.timer == 0 && a.mode == Mode::Windup {
                    if close && !shield {
                        if let Some(k) = kit
                            .as_deref_mut()
                            .filter(|k| k.mode == DEFENSE || profile == 3)
                        {
                            k.base = k.base.saturating_sub(e.weapon.damage)
                        } else if !dodge {
                            s[2] = s[2].saturating_sub(
                                e.weapon
                                    .damage
                                    .saturating_sub(e.weapon.damage.saturating_mul(armor) / 6),
                            )
                        }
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
            let goal = if visible || rally {
                a.mode = Mode::Chase;
                target.xz()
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
            a.steer(goal, 1. / self.hz as f32, self.hz, &self.nav, field);
            let next = a.pos;
            if self.agents.iter().enumerate().any(|(j, b)| {
                j != i
                    && b.health > 0
                    && next.distance(b.pos) < 0.85
                    && next.distance(b.pos) < before.distance(b.pos)
            }) {
                self.agents[i].pos = before;
            }
            if let Some(s) = &mut self.squad {
                s.turn(i, self.agents[i].pos - before)
            }
        }
        if let Some(s) = &mut self.squad {
            s.move_people(&self.agents, field, &self.nav, player.xz(), self.hz, shield)
        }
        if let Some(k) = kit
            && (k.endless() || profile == 3)
            && self.defeated()
            && (profile == 3 || k.mode == SURVIVAL || k.wave < k.waves)
        {
            k.wave += 1;
            for a in &mut self.agents {
                a.pos = a.spec.home;
                a.health = a.spec.health.saturating_add((k.wave - 1).min(12) * 5);
                a.mode = Mode::Guard;
                a.timer = self.hz;
                a.replan = 0;
                a.flash = 0;
                a.memory = 0;
                a.last = a.pos;
                a.waypoint = a.pos;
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
            || (self.ground.is_some() && g.walkable.is_empty())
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
        let field = Field {
            walls: &self.statics,
            mask: &g.walkable,
        };
        let mut agents = Vec::new();
        for &e in specs {
            if !(0.1..=12.).contains(&e.speed)
                || !(e.weapon.range..=60.).contains(&e.sight)
                || !e.weapon.valid()
                || e.health == 0
                || e.windup == 0
                || [e.home, e.patrol]
                    .iter()
                    .any(|&p| !p.is_finite() || p.abs().max_element() > 79. || !field.free(p, p))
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
            nav: field.grid(),
            mask: g.walkable.clone(),
            squad: None,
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
        let n = c.agents.len();
        if out.len() == 2 + 7 * n {
            let field = Field {
                walls: &self.statics,
                mask: &c.mask,
            };
            for (v, a) in out[2 + 6 * n..].iter_mut().zip(&c.agents) {
                *v = field.point(a.pos).y;
            }
        } else if out.len() != 2 + 6 * n {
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
