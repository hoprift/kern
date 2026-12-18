//! Optional fixed-tick perception. Sight never uses the position of a hidden
//! target as a memory. Sound carries its own origin, independently of vision.
use crate::{
    CollisionEvent, Engine, EntityId, EventKind, Fracture, StaticColliders, World,
    collision::ray_shape, hash::Fnv1a, interaction::obstacle,
};
use glam::{Quat, Vec3};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SoundKind {
    Step = 1,
    Vehicle,
    Impact,
    Break,
}

#[derive(Debug, Clone, Copy)]
pub struct Noise {
    pub source: Option<EntityId>,
    pub kind: SoundKind,
    pub position: Vec3,
    pub radius: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct Sighting {
    pub target: EntityId,
    pub position: Vec3,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Attention {
    Calm,
    Curious,
    Alert,
}

#[derive(Debug, Clone)]
pub struct Observer {
    watch: Option<EntityId>,
    pub id: EntityId,
    pub eye: Vec3,
    pub yaw: f32,
    pub range: f32,
    pub half_angle: f32,
    pub seen: Option<Sighting>,
    pub heard: Option<Noise>,
    pub seen_left: f32,
    pub heard_left: f32,
    pub visible: bool,
    eye_height: f32,
}

impl Observer {
    pub fn attention(&self) -> Attention {
        if self.visible {
            Attention::Alert
        } else if self.seen.is_some() || self.heard.is_some() {
            Attention::Curious
        } else {
            Attention::Calm
        }
    }

    fn listen(&mut self, noise: Noise) {
        if noise.kind == SoundKind::Step && self.watch.is_some() && self.watch != noise.source {
            return;
        }
        if noise.source == Some(self.id) {
            return;
        }
        let strength = |n: Noise| n.radius - self.eye.distance(n.position);
        if strength(noise) < 0. {
            return;
        }
        // Keep the most prominent sound during a short burst of debris hits.
        if self.heard_left > 1.65
            && self
                .heard
                .is_some_and(|old| strength(old) > strength(noise))
        {
            return;
        }
        self.heard = Some(noise);
        self.heard_left = 2.;
    }

    fn sight(&mut self, world: &World, statics: &StaticColliders) {
        let forward = Quat::from_rotation_y(self.yaw) * Vec3::Z;
        self.visible = false;
        let mut closest = self.range;
        for target in world.iter() {
            if target.id() == self.id || self.watch.is_some_and(|id| id != target.id()) {
                continue;
            }
            let lift = if let Some(ch) = &target.character {
                ch.current_height() * (2. / 3.)
            } else if target.vehicle.is_some() {
                0.35
            } else {
                continue;
            };
            let position = target.transform.position + Vec3::Y * lift;
            let delta = position - self.eye;
            let distance = delta.length();
            let horizontal = Vec3::new(delta.x, 0., delta.z);
            if distance > closest
                || distance < 1e-5
                || horizontal.dot(forward) < horizontal.length() * self.half_angle.cos()
            {
                continue;
            }
            if self.clearance(
                world,
                statics,
                delta / distance,
                distance,
                Some(target.id()),
            ) < distance
            {
                continue;
            }
            self.visible = true;
            self.seen = Some(Sighting {
                target: target.id(),
                position,
            });
            self.seen_left = 4.;
            closest = distance;
        }
    }

    fn clearance(
        &self,
        world: &World,
        statics: &StaticColliders,
        dir: Vec3,
        limit: f32,
        ignore: Option<EntityId>,
    ) -> f32 {
        let mut length = statics
            .raycast(self.eye, dir, limit)
            .map_or(limit, |hit| hit.distance);
        for e in world.iter() {
            if e.id() == self.id || Some(e.id()) == ignore || e.body.is_some_and(|b| b.trigger) {
                continue;
            }
            if let Some(c) = e.collider {
                for (part, offset) in e.parts(c) {
                    if let Some(t) = ray_shape(
                        self.eye,
                        dir,
                        &obstacle(part.shape, e.transform.position + offset),
                    ) {
                        length = length.min(t);
                    }
                }
            }
        }
        length
    }

    /// Horizontal debug fan at eye height. Actual target rays use target height.
    pub fn fan(&self, engine: &Engine, segments: u32) -> impl Iterator<Item = Vec3> {
        (0..=segments).map(move |i| {
            let angle = self.yaw + self.half_angle * (2. * i as f32 / segments.max(1) as f32 - 1.);
            let dir = Quat::from_rotation_y(angle) * Vec3::Z;
            self.eye + dir * self.clearance(engine.world(), engine.statics(), dir, self.range, None)
        })
    }
}

#[derive(Default, Debug, Clone)]
pub(crate) struct Senses {
    observers: Vec<Observer>,
    noises: Vec<Noise>,
}

impl Engine {
    pub fn add_observer(
        &mut self,
        id: EntityId,
        eye_height: f32,
        range: f32,
        fov_degrees: f32,
    ) -> bool {
        self.watch_target(id, eye_height, range, fov_degrees, None)
    }

    pub(crate) fn watch_target(
        &mut self,
        id: EntityId,
        eye_height: f32,
        range: f32,
        fov_degrees: f32,
        watch: Option<EntityId>,
    ) -> bool {
        let Some(e) = self.world().get(id) else {
            return false;
        };
        if !eye_height.is_finite()
            || !(0.0..=10.).contains(&eye_height)
            || !range.is_finite()
            || range <= 0.
            || !(1.0..=180.).contains(&fov_degrees)
            || self.senses.observers.iter().any(|o| o.id == id)
        {
            return false;
        }
        let mut o = Observer {
            watch,
            id,
            eye: e.transform.position + Vec3::Y * eye_height,
            yaw: e.transform.rotation.to_euler(glam::EulerRot::YXZ).0,
            range,
            half_angle: fov_degrees.to_radians() * 0.5,
            eye_height,
            visible: false,
            seen: None,
            heard: None,
            seen_left: 0.,
            heard_left: 0.,
        };
        o.sight(self.world(), self.statics());
        self.senses.observers.push(o);
        true
    }

    pub fn observers(&self) -> &[Observer] {
        &self.senses.observers
    }
}

impl Senses {
    pub(crate) fn observers(&self) -> &[Observer] {
        &self.observers
    }
    pub fn enabled(&self) -> bool {
        !self.observers.is_empty()
    }

    pub fn impact(&mut self, position: Vec3, impulse: f32) {
        if impulse >= 4. {
            self.noises.push(Noise {
                source: None,
                position,
                radius: (5. + impulse.sqrt() * 1.8).min(20.),
                kind: SoundKind::Impact,
            });
        }
    }

    pub fn observe(
        &mut self,
        world: &World,
        statics: &StaticColliders,
        events: &[CollisionEvent],
        breaks: &[Fracture],
        dt: f32,
        tick: u64,
    ) {
        if !self.enabled() {
            return;
        }
        for ev in events {
            if ev.kind == EventKind::Begin
                && let (Some(a), Some(b)) = (world.get(ev.a), world.get(ev.b))
            {
                self.impact(
                    (a.transform.position + b.transform.position) * 0.5,
                    ev.impulse,
                );
            }
        }
        for f in breaks {
            self.noises.push(Noise {
                source: Some(f.source),
                position: f.center,
                radius: 24.,
                kind: SoundKind::Break,
            });
        }
        // Sample locomotion at a fixed cadence, independent of render frames.
        let pulse = |seconds: f32| tick.is_multiple_of((seconds / dt).round().max(1.) as u64);
        if pulse(0.35) || pulse(0.2) {
            for e in world.iter() {
                let v = e.velocity.linear;
                let speed = v.x.hypot(v.z);
                let position = e.transform.position;
                if pulse(0.35)
                    && speed > 0.6
                    && e.character
                        .is_some_and(|ch| ch.state.grounded && !ch.state.crouching)
                {
                    self.noises.push(Noise {
                        source: Some(e.id()),
                        kind: SoundKind::Step,
                        position,
                        radius: (6. + speed * 1.6).min(18.),
                    });
                }
                if pulse(0.2) && speed > 0.4 && e.vehicle.is_some() {
                    self.noises.push(Noise {
                        source: Some(e.id()),
                        kind: SoundKind::Vehicle,
                        position,
                        radius: (12. + speed).min(25.),
                    });
                }
            }
        }
        self.observers.retain_mut(|o| {
            let Some(actor) = world.get(o.id) else {
                return false;
            };
            o.eye = actor.transform.position + Vec3::Y * o.eye_height;
            o.yaw = actor.transform.rotation.to_euler(glam::EulerRot::YXZ).0;
            o.seen_left = (o.seen_left - dt).max(0.);
            o.heard_left = (o.heard_left - dt).max(0.);
            if o.seen_left < 0.0001 {
                o.seen_left = 0.;
                o.seen = None;
            }
            if o.heard_left < 0.0001 {
                o.heard_left = 0.;
                o.heard = None;
            }
            o.sight(world, statics);
            for &noise in &self.noises {
                o.listen(noise);
            }
            true
        });
        self.noises.clear();
    }

    pub fn hash_into(&self, h: &mut Fnv1a) {
        for o in &self.observers {
            h.write_u64(0x53454e5345);
            h.write_u64(u64::from(o.id.to_bits()));
            h.write_f32s(&[
                o.eye_height,
                o.range,
                o.half_angle,
                o.seen_left,
                o.heard_left,
            ]);
            h.write_u64(u64::from(o.visible));
            if let Some(s) = o.seen {
                h.write_u64(u64::from(s.target.to_bits()));
                h.write_f32s(&s.position.to_array());
            }
            if let Some(n) = o.heard {
                h.write_u64(n.kind as u64);
                h.write_u64(n.source.map_or(0, |id| u64::from(id.to_bits())));
                h.write_f32s(&n.position.to_array());
                h.write_f32s(&[n.radius]);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Body, Collider, StaticShape, Transform};

    #[test]
    fn limits_direction_and_rotated_cover() {
        let mut sim = Engine::new(Default::default());
        let id = sim.spawn(Transform::IDENTITY);
        assert!(!sim.add_observer(id, 1., f32::NAN, 90.));
        assert!(sim.add_observer(id, 1., 10., 90.));
        assert!(!sim.add_observer(id, 1., 20., 90.));
        let car = sim.spawn_vehicle(Vec3::new(0., 0.5, -4.), 0., Default::default());
        for (x, z, visible) in [
            (0., -4., false),
            (0., 11., false),
            (5., 3., false),
            (0., 7., true),
        ] {
            sim.world_mut().get_mut(car).unwrap().transform.position = Vec3::new(x, 0.5, z);
            sim.step();
            assert_eq!(sim.observers()[0].visible, visible);
        }
        let cover = sim
            .add_static(StaticShape::Box {
                center: Vec3::new(0., 1., 3.),
                half: Vec3::ONE,
                yaw: 0.6,
            })
            .unwrap();
        sim.step();
        assert_eq!(sim.observers()[0].attention(), Attention::Curious);
        sim.remove_static(cover);
        let wall = sim.spawn(Transform::from_position(Vec3::new(0., 1., 3.)));
        let e = sim.world_mut().get_mut(wall).unwrap();
        e.collider = Some(Collider::aabb(Vec3::ONE));
        e.body = Some(Body::fixed());
        sim.step();
        assert!(!sim.observers()[0].visible);
        sim.world_mut()
            .get_mut(wall)
            .unwrap()
            .body
            .as_mut()
            .unwrap()
            .trigger = true;
        sim.step();
        assert!(sim.observers()[0].visible);
        let last = sim.observers()[0].seen.unwrap().position;
        sim.world_mut().get_mut(car).unwrap().transform.position.z = -5.;
        sim.step();
        assert_eq!(sim.observers()[0].seen.unwrap().position, last);
        for _ in 1..240 {
            sim.step();
        }
        assert_eq!(sim.observers()[0].attention(), Attention::Calm);
        assert!(sim.observers()[0].seen.is_none());
    }

    #[test]
    fn hearing_is_local_and_does_not_reveal_a_target() {
        let mut sim = Engine::new(Default::default());
        for x in [0., 40.] {
            let id = sim.spawn(Transform::from_position(Vec3::X * x));
            assert!(sim.add_observer(id, 1., 10., 100.));
        }
        sim.senses.impact(-Vec3::Z * 5., 12.);
        sim.step();
        assert_eq!(sim.observers()[0].attention(), Attention::Curious);
        assert!(sim.observers()[0].seen.is_none());
        assert_eq!(sim.observers()[1].attention(), Attention::Calm);
        sim.reset();
        assert!(sim.observers().is_empty());
    }
}
