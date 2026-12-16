//! Optional scene events. Observers never feed back into simulation or hashes.
use crate::{
    EntityId, StaticShape, World,
    collision::{point_inside, ray_shape},
};
use glam::Vec3;

#[derive(Debug, Clone)]
struct Zone {
    actor: EntityId,
    key: u32,
    shape: StaticShape,
    inside: bool,
}

#[derive(Default, Debug, Clone)]
pub struct Signals {
    enabled: bool,
    zones: Vec<Zone>,
    // tick, kind, entity, zone. Keep a hard limit for clients that never drain.
    queue: Vec<u32>,
    dropped: u32,
}

impl Signals {
    pub fn enable(&mut self) {
        self.enabled = true;
    }
    pub fn add(&mut self, actor: EntityId, key: u32, center: Vec3, half: Vec3) -> bool {
        if half.min_element() <= 0.0 {
            return false;
        }
        self.watch(
            actor,
            key,
            StaticShape::Box {
                center,
                half,
                yaw: 0.0,
            },
        )
    }
    pub fn watch(&mut self, actor: EntityId, key: u32, shape: StaticShape) -> bool {
        if self.zones.len() >= 256
            || shape.validate().is_err()
            || self.zones.iter().any(|z| z.key == key && z.actor == actor)
        {
            return false;
        }
        self.enable();
        self.zones.push(Zone {
            actor,
            key,
            shape,
            inside: false,
        });
        true
    }
    pub(crate) fn emit(&mut self, tick: u64, kind: u32, actor: EntityId, key: u32) {
        if !self.enabled {
            return;
        }
        if self.queue.len() >= 4 * 8192 {
            self.dropped = self.dropped.saturating_add(1);
            return;
        }
        self.queue.extend([tick as u32, kind, actor.to_bits(), key]);
    }
    pub(crate) fn observe(&mut self, world: &World, tick: u64) {
        for i in 0..self.zones.len() {
            let z = &mut self.zones[i];
            let entity = world.get(z.actor);
            let inside = entity.is_some_and(|e| point_inside(e.transform.position, &z.shape));
            let crossed = !z.inside
                && !inside
                && entity.is_some_and(|e| {
                    let from = e.previous_transform.position;
                    let delta = e.transform.position - from;
                    let n = delta.length();
                    n > 0.0 && ray_shape(from, delta / n, &z.shape).is_some_and(|t| t <= n)
                });
            if crossed {
                let (actor, key) = (z.actor, z.key);
                self.emit(tick, 1, actor, key);
                self.emit(tick, 2, actor, key);
            } else if inside != z.inside {
                z.inside = inside;
                let (actor, key) = (z.actor, z.key);
                self.emit(tick, if inside { 1 } else { 2 }, actor, key);
            }
        }
    }
    pub fn drain(&mut self) -> Vec<u32> {
        if self.dropped > 0 {
            self.queue
                .extend([0, 5, 0, std::mem::take(&mut self.dropped)]);
        }
        std::mem::take(&mut self.queue)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn swept_boundary_reentry_and_reset() {
        let mut world = World::new();
        let id = world.spawn(crate::Transform::default());
        let mut s = Signals::default();
        for k in [3, 4] {
            assert!(s.add(id, k, Vec3::ZERO, Vec3::ONE))
        }
        for (tick, x, expected) in [
            (1, -2., vec![1, 2, 1, 2]),
            (2, 2., vec![1, 2, 1, 2]),
            (3, 1., vec![1, 1]),
            (4, 1., vec![]),
            (5, 2., vec![2, 2]),
            (6, 0., vec![1, 1]),
        ] {
            let e = world.get_mut(id).unwrap();
            e.previous_transform = e.transform;
            e.transform.position.x = x;
            s.observe(&world, tick);
            let events = s.drain();
            assert_eq!(events.chunks(4).map(|a| a[1]).collect::<Vec<_>>(), expected);
            for a in events.chunks(4) {
                assert_eq!(a[0], tick as u32);
                assert_eq!(a[2], id.to_bits());
            }
        }
        s = Signals::default();
        s.observe(&world, 7);
        assert!(s.drain().is_empty())
    }
}
