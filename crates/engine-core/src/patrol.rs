//! Guard decisions use observations from the preceding fixed tick. Only
//! the finish check reads the player's actual position.
use crate::{
    Engine, EntityId, InputState, World,
    hash::Fnv1a,
    navigation::{Navigation, walk_toward},
    perception::Observer,
};
use glam::{Vec3, Vec3Swizzles};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Task {
    Patrol,
    Investigate,
    Chase,
    Assist,
    Search,
    Return,
}

#[derive(Debug, Clone)]
pub struct Guard {
    pub id: EntityId,
    pub task: Task,
    pub goal: Vec3,
    pub reported_by: Option<EntityId>,
    ends: [Vec3; 2],
    next: usize,
    memory: f32,
    route: Vec<Vec3>,
    waypoint: usize,
    input: InputState,
}

#[derive(Debug, Clone)]
pub struct Patrol {
    pub guards: Vec<Guard>,
    pub exit: Vec3,
    pub detected: bool,
    pub finished: bool,
    player: EntityId,
    nav: Navigation,
}

impl Engine {
    /// Flat arena. Each guard starts at one endpoint of its patrol.
    pub fn start_patrol(
        &mut self,
        player: EntityId,
        exit: Vec3,
        posts: &[(EntityId, Vec3)],
    ) -> bool {
        let valid = |id| self.world().get(id).is_some_and(|e| e.character.is_some());
        if self.patrol.is_some()
            || !self.observers().is_empty()
            || !valid(player)
            || !exit.is_finite()
            || posts.is_empty()
            || posts.len() > 16
            || posts.iter().enumerate().any(|(i, &(id, p))| {
                id == player || !valid(id) || !p.is_finite() || posts[..i].iter().any(|x| x.0 == id)
            })
        {
            return false;
        }
        let nav = Navigation::sample(Vec3::ZERO, 14, 1., |p| {
            (!self.statics().overlaps_sphere(p + Vec3::Y * 0.8, 0.48)).then_some(p)
        });
        let mut guards = Vec::new();
        for &(id, goal) in posts {
            let home = self.world().get(id).unwrap().transform.position;
            self.watch_target(id, 1.58, 9., 82., Some(player));
            guards.push(Guard {
                id,
                task: Task::Patrol,
                goal,
                ends: [home, goal],
                next: 1,
                memory: 0.,
                reported_by: None,
                route: vec![],
                waypoint: 0,
                input: InputState::default(),
            });
        }
        self.patrol = Some(Patrol {
            guards,
            nav,
            exit,
            player,
            detected: false,
            finished: false,
        });
        true
    }
    pub fn patrol(&self) -> Option<&Patrol> {
        self.patrol.as_ref()
    }
}

impl Patrol {
    pub(crate) fn command(&self, id: EntityId) -> Option<InputState> {
        if self.finished && id == self.player {
            return Some(InputState::default());
        }
        self.guards.iter().find(|g| g.id == id).map(|g| g.input)
    }

    pub(crate) fn steer(&mut self, world: &mut World, dt: f32) {
        for g in &mut self.guards {
            g.input = InputState::default();
            if self.finished {
                continue;
            }
            let Some(actor) = world.get_mut(g.id) else {
                continue;
            };
            let p = actor.transform.position;
            // Look around at the remembered position without tracking a hidden player.
            if matches!(g.task, Task::Investigate | Task::Search)
                && p.xz().distance(g.goal.xz()) < 1.15
            {
                if let Some(ch) = actor.character.as_mut() {
                    ch.state.yaw = (ch.state.yaw + dt * 2.4).rem_euclid(std::f32::consts::TAU);
                }
                continue;
            }
            if g.task == Task::Assist && p.xz().distance(g.goal.xz()) < 1.65 {
                continue;
            }
            // Direct pursuit is safe while the line of sight is clear. Other
            // tasks follow the sampled static grid around cover.
            let destination = if g.task == Task::Chase {
                g.goal
            } else {
                if g.route.is_empty() {
                    g.route = self.nav.path(p, Some(g.goal), &[]);
                    g.waypoint = usize::from(g.route.len() > 1);
                }
                while g
                    .route
                    .get(g.waypoint)
                    .is_some_and(|q| q.xz().distance(p.xz()) < 0.24)
                {
                    g.waypoint += 1;
                }
                g.route.get(g.waypoint).copied().unwrap_or(g.goal)
            };
            let delta = destination.xz() - p.xz();
            if delta.length() < if g.task == Task::Chase { 0.8 } else { 0.16 } {
                continue;
            }
            g.input = walk_toward(delta);
            if matches!(g.task, Task::Chase | Task::Assist) {
                g.input.actions |= InputState::ACTION_RUN;
            }
        }
    }

    pub(crate) fn decide(&mut self, world: &World, observers: &[Observer], dt: f32) {
        if self.finished {
            return;
        }
        let report = observers
            .iter()
            .filter(|o| o.visible && self.guards.iter().any(|g| g.id == o.id))
            .find_map(|o| o.seen.map(|s| (o.id, s.position)));
        self.detected |= report.is_some();
        self.finished = world
            .get(self.player)
            .is_some_and(|p| p.transform.position.distance(self.exit) < 1.35);
        for g in &mut self.guards {
            let Some(o) = observers.iter().find(|o| o.id == g.id) else {
                continue;
            };
            let here = o.eye.xz();
            let reached = here.distance(g.goal.xz()) < 0.65;
            g.memory = (g.memory - dt).max(0.);
            let (task, goal) = if let Some((source, spot)) = report {
                g.memory = 4.;
                if let Some(own) = o.seen.filter(|_| o.visible) {
                    g.reported_by = None;
                    (Task::Chase, own.position)
                } else {
                    g.reported_by = Some(source);
                    (Task::Assist, spot)
                }
            } else if matches!(g.task, Task::Chase | Task::Assist | Task::Search) && g.memory > 0. {
                (Task::Search, g.goal)
            } else if let Some(noise) = o.heard {
                g.reported_by = None;
                g.memory = 2.;
                (Task::Investigate, noise.position)
            } else if g.task == Task::Investigate && g.memory > 0. {
                (Task::Search, g.goal)
            } else {
                g.reported_by = None;
                if !matches!(g.task, Task::Return | Task::Patrol) {
                    g.next = usize::from(
                        here.distance_squared(g.ends[1].xz())
                            < here.distance_squared(g.ends[0].xz()),
                    );
                    (Task::Return, g.ends[g.next])
                } else if reached {
                    g.next ^= 1;
                    (Task::Patrol, g.ends[g.next])
                } else {
                    (g.task, g.goal)
                }
            };
            // Keep each route until a task change or a new destination cell.
            if task != g.task || goal.xz().round() != g.goal.xz().round() {
                g.route.clear();
                g.waypoint = 0;
            }
            g.goal = Vec3::new(goal.x, 0., goal.z);
            g.task = task;
        }
    }

    pub(crate) fn hash_into(&self, h: &mut Fnv1a) {
        h.write_u64(0x504154524f4c);
        h.write_u64(self.player.to_bits().into());
        h.write_u64(self.detected as u64 | (self.finished as u64) << 1);
        h.write_f32s(&self.exit.to_array());
        for g in &self.guards {
            h.write_u64(g.id.to_bits().into());
            h.write_u64(g.task as u64);
            h.write_u64(g.reported_by.map_or(0, |id| id.to_bits() as u64));
            h.write_u64(g.next as u64);
            h.write_u64(g.waypoint as u64);
            h.write_u64(g.route.len() as u64);
            h.write_f32s(&[g.memory]);
            for p in g.ends.iter().chain([&g.goal]).chain(&g.route) {
                h.write_f32s(&p.to_array());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::StaticShape;

    #[test]
    fn radio_shares_a_sighting_once_then_search_expires() {
        let mut sim = Engine::new(Default::default());
        sim.add_static(StaticShape::Box {
            center: -Vec3::Y,
            half: Vec3::new(16., 1., 16.),
            yaw: 0.,
        });
        let mut spawn = |x, z| {
            sim.spawn_character(Vec3::new(x, 0., z), 0., Default::default())
                .unwrap()
        };
        let player = spawn(0., 5.);
        let a = spawn(0., 0.);
        let b = spawn(10., 0.);
        let end = Vec3::new(4., 0., 0.);
        assert!(!sim.start_patrol(player, end, &[(a, end), (a, end)]));
        assert!(sim.observers().is_empty());
        assert!(sim.start_patrol(player, end, &[(a, end), (b, end)]));
        sim.step();
        let team = sim.patrol().unwrap();
        assert_eq!(team.guards[0].task, Task::Chase);
        assert_eq!(team.guards[1].task, Task::Assist);
        assert_eq!(team.guards[1].reported_by, Some(a));
        assert!(!sim.observers()[1].visible);
        let known = team.guards[0].goal;
        sim.world_mut().get_mut(player).unwrap().transform.position = Vec3::new(-12., 0., -13.);
        for _ in 0..60 {
            sim.step();
        }
        for g in &sim.patrol().unwrap().guards {
            assert_eq!(g.task, Task::Search);
            assert_eq!(g.goal, known);
        }
        for _ in 0..240 {
            sim.step();
        }
        assert!(
            sim.patrol()
                .unwrap()
                .guards
                .iter()
                .all(|g| matches!(g.task, Task::Return | Task::Patrol))
        );
        sim.reset();
        assert!(sim.patrol().is_none());
    }
}
