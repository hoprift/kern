//! Local exploration: navigation over sampled ground and possession of a parked car.
use crate::navigation::{Blocker, Navigation, walk_toward};
use crate::{Engine, EntityId, InputState, StaticColliders, World, hash::Fnv1a};
use glam::{Vec3, Vec3Swizzles};

#[derive(Debug, Clone)]
pub(crate) struct Explore {
    pub driver: EntityId,
    pub car: EntityId,
    pub npc: EntityId,
    pub riding: bool,
    held: bool,
    route: Vec<Vec3>,
    next: usize,
    nav: Navigation,
    endpoints: [Vec3; 2],
    goal: usize,
    cooldown: u8,
}

fn ground(s: &StaticColliders, mut p: Vec3) -> Option<Vec3> {
    if let Some(t) = s.terrain() {
        if !t.inside(p.x, p.z) || t.is_hole(p.x, p.z) || t.normal_at(p.x, p.z).y < 0.73 {
            return None;
        }
        p.y = t.height_at(p.x, p.z);
    }
    // A Forma pavement can be slightly above the heightfield.
    if let Some(hit) = s.raycast(p + Vec3::Y * 0.32, Vec3::NEG_Y, 0.34) {
        p.y = hit.point.y;
    }
    for y in [0.42, 0.9, 1.42] {
        if s.overlaps_sphere(p + Vec3::Y * y, 0.36) {
            return None;
        }
    }
    Some(p)
}

fn door(w: &World, s: &StaticColliders, car: EntityId) -> Option<Vec3> {
    let t = w.get(car)?.transform;
    for x in [2., -2.] {
        let p = t.position + t.rotation * Vec3::new(x, -0.5, 0.);
        if let Some(q) = ground(s, p)
            && (p.y - q.y).abs() < 0.65
            && s.raycast(
                t.position + Vec3::Y * 0.4,
                q + Vec3::Y * 0.9 - t.position - Vec3::Y * 0.4,
                2.,
            )
            .is_none()
            && !w
                .iter()
                .any(|e| e.character.is_some() && e.transform.position.distance(q) < 0.8)
        {
            return Some(q);
        }
    }
    None
}

impl Engine {
    pub fn start_exploring(&mut self, car: EntityId) -> bool {
        self.prepare_queries();
        if self.explore.is_some() {
            return false;
        }
        let Some(e) = self.world().get(car).filter(|e| e.vehicle.is_some()) else {
            return false;
        };
        let origin = e.transform.position - Vec3::Y * 0.5;
        let Some(p) = door(self.world(), self.statics(), car) else {
            return false;
        };
        let nav = Navigation::sample(origin, 10, 1., |p| ground(self.statics(), p));
        let route = nav.path(
            origin + Vec3::new(-4., 0., -5.),
            None,
            &[Blocker {
                center: origin.xz(),
                radius: 3.4,
            }],
        );
        if route.len() < 3 {
            return false;
        }
        let endpoints = [route[0], route[route.len() - 1]];
        let driver = self
            .spawn_character(p, e.vehicle.unwrap().state.yaw, Default::default())
            .unwrap();
        let npc = self
            .spawn_character(route[0], 0., Default::default())
            .unwrap();
        self.explore = Some(Explore {
            car,
            driver,
            npc,
            riding: false,
            held: false,
            route,
            next: 1,
            nav,
            endpoints,
            goal: 1,
            cooldown: 0,
        });
        true
    }
    pub fn exploration(&self) -> Option<(EntityId, EntityId, bool)> {
        self.explore.as_ref().map(|x| (x.driver, x.npc, x.riding))
    }
}
impl Explore {
    pub fn hash(&self, h: &mut Fnv1a) {
        for v in [self.driver, self.npc, self.car] {
            h.write_u64(v.to_bits() as u64);
        }
        h.write_u64(
            (self.next as u64) << 3
                | (self.goal as u64) << 2
                | (self.held as u64) << 1
                | self.riding as u64,
        );
        h.write_u64(self.cooldown as u64);
        for p in &self.endpoints {
            h.write_f32s(&p.to_array());
        }
        for p in &self.route {
            h.write_f32s(&p.to_array());
        }
    }
    // The local controller treats the vehicle footprint as a rounded
    // rectangle. It cannot push the parked car or walk through it.
    pub fn separate_car(&self, w: &mut World, s: &StaticColliders) {
        let t = w.get(self.car).unwrap().transform;
        for id in [self.driver, self.npc] {
            if self.riding && id == self.driver {
                continue;
            }
            let e = w.get_mut(id).unwrap();
            let local = t.rotation.conjugate() * (e.transform.position - t.position);
            if local.y > 1.1 || local.y < -2. {
                continue;
            }
            let nearest = local.clamp(Vec3::new(-0.9, -2., -2.1), Vec3::new(0.9, 1.1, 2.1));
            let offset = local - nearest;
            let Some(ch) = e.character.as_mut() else {
                continue;
            };
            if offset.length_squared() >= ch.config.radius.powi(2) {
                continue;
            }
            let dir =
                offset
                    .try_normalize()
                    .unwrap_or(if local.x < 0. { Vec3::NEG_X } else { Vec3::X });
            let normal = t.rotation * dir;
            let candidate = t.position + t.rotation * (nearest + dir * ch.config.radius);
            if ground(s, candidate).is_some() {
                e.transform.position = candidate;
                ch.state.velocity -= normal * ch.state.velocity.dot(normal).min(0.);
                e.velocity.linear = ch.state.velocity;
            }
        }
    }

    pub fn before(&mut self, w: &mut World, s: &StaticColliders, input: InputState) -> InputState {
        let interact = input.has(16);
        let edge = interact && !self.held;
        self.held = interact;
        let car = w.get(self.car).unwrap();
        if edge && car.velocity.linear.length() < 0.5 {
            if self.riding {
                if let Some(p) = door(w, s, self.car) {
                    let e = w.get_mut(self.driver).unwrap();
                    e.transform.position = p;
                    e.previous_transform = e.transform;
                    self.riding = false;
                }
            } else if car
                .transform
                .position
                .distance(w.get(self.driver).unwrap().transform.position)
                < 3.2
            {
                self.riding = true;
                let e = w.get_mut(self.driver).unwrap();
                e.character.as_mut().unwrap().state.velocity = Vec3::ZERO;
                e.velocity.linear = Vec3::ZERO;
            }
        }
        let p = w.get(self.npc).unwrap().transform.position;
        let blocks = [
            Blocker {
                center: w.get(self.car).unwrap().transform.position.xz(),
                radius: 2.8,
            },
            Blocker {
                center: w.get(self.driver).unwrap().transform.position.xz(),
                radius: 1.1,
            },
        ];
        if p.xz().distance(self.endpoints[self.goal].xz()) < 0.4 {
            self.goal = 1 - self.goal;
            self.next = self.route.len();
            self.cooldown = 0;
        }
        if self.next < self.route.len() && p.xz().distance(self.route[self.next].xz()) < 0.35 {
            self.next += 1;
        }
        self.cooldown = self.cooldown.saturating_sub(1);
        let blocked = self
            .route
            .iter()
            .skip(self.next)
            .take(3)
            .scan(p.xz(), |previous, q| {
                let segment = (*previous, q.xz());
                *previous = q.xz();
                Some(segment)
            })
            .any(|(a, b)| blocks.iter().any(|obstacle| obstacle.crosses(a, b)));
        if blocked || self.next >= self.route.len() {
            if self.cooldown > 0 {
                return InputState::default();
            }
            self.route = self.nav.path(p, Some(self.endpoints[self.goal]), &blocks);
            self.next = 1;
            self.cooldown = 12;
        }
        self.route
            .get(self.next)
            .map_or_else(InputState::default, |q| walk_toward(q.xz() - p.xz()))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn switch_and_patrol() {
        let mut e = Engine::new(Default::default());
        let car = e.spawn_vehicle(Vec3::Y * 0.5, 0., Default::default());
        assert!(e.start_exploring(car));
        let (_, npc, _) = e.exploration().unwrap();
        let start = e.world().get(npc).unwrap().transform.position;
        e.set_input(InputState::with_actions(glam::Vec2::ZERO, 16));
        for _ in 0..60 {
            e.step()
        }
        assert!(e.exploration().unwrap().2);
        assert!(start.distance(e.world().get(npc).unwrap().transform.position) > 1.);
        e.set_input(InputState::default());
        e.step();
        e.set_input(InputState::with_actions(glam::Vec2::ZERO, 16));
        e.step();
        assert!(!e.exploration().unwrap().2);
    }
}
