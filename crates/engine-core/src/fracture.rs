//! Fixed 2x2x2 fracture pattern, committed only after all contact passes.
use crate::{Engine, Entity, EntityId, Shape, World};
use glam::Vec3;

const MAX_BREAKS: usize = 16;

#[derive(Clone, Debug)]
pub struct Fracture {
    pub center: Vec3,
    pub source: EntityId,
    pub pieces: [EntityId; 8],
    pub impulse: f32,
    pub tick: u64,
}

#[derive(Default, Clone, Debug)]
pub(crate) struct Fractures {
    targets: Vec<EntityId>,
    pub events: Vec<Fracture>,
}

impl Entity {
    pub(crate) fn record_hit(&mut self, impulse: f32) {
        if self.break_limit.is_some() && impulse.is_finite() {
            self.impact = self.impact.max(impulse);
        }
    }

    fn eligible(&self) -> bool {
        self.compound.is_none()
            && self.vehicle.is_none()
            && self.character.is_none()
            && self.player.is_none()
            && self
                .body
                .is_some_and(|b| !b.trigger && b.inv_mass() > 0. && (8. * b.inv_mass()).is_finite())
            && self
                .collider
                .is_some_and(|c| !c.planar && matches!(c.shape, Shape::Obb { .. }))
    }
}

impl Engine {
    /// Reserve eight fragment slots until reset. Reject excess targets up front.
    pub fn set_breakable(&mut self, id: EntityId, limit: f32) -> bool {
        if !limit.is_finite() || limit <= 0. || !self.world().get(id).is_some_and(Entity::eligible)
        {
            return false;
        }
        let state = &mut self.fractures;
        if !state.targets.contains(&id) {
            if state.targets.len() + state.events.len() >= MAX_BREAKS {
                return false;
            }
            state.targets.push(id);
            state.targets.sort_unstable();
        }
        self.world_mut().get_mut(id).unwrap().break_limit = Some(limit);
        true
    }

    pub fn fractures(&self) -> &[Fracture] {
        &self.fractures.events
    }
}

impl Fractures {
    pub fn resolve(&mut self, world: &mut World, tick: u64) {
        self.targets.retain(|&id| {
            let Some(e) = world.get_mut(id) else {
                return false;
            };
            let impulse = std::mem::take(&mut e.impact);
            if !e.eligible() || e.break_limit.is_none_or(|limit| impulse < limit) {
                return true;
            }
            let mut body = e.body.unwrap();
            let mut collider = e.collider.unwrap();
            let Shape::Obb { half, rotation } = collider.shape else {
                unreachable!()
            };
            let mut pose = e.transform;
            let velocity = e.velocity;
            let center = pose.position;
            body.mass /= 8.;
            // Leave a narrow seam so adjacent pieces start without penetration.
            pose.scale *= 0.48;
            collider.shape = Shape::Obb {
                half: half * 0.48,
                rotation,
            };
            let spread = (impulse * body.inv_mass() / 32.).min(4.);
            world.despawn(id);
            let pieces = std::array::from_fn(|i| {
                let sign = |mask| if i & mask == 0 { -1. } else { 1. };
                let offset = rotation * (half * Vec3::new(sign(1), sign(2), sign(4)) * 0.5);
                pose.position = center + offset;
                let child = world.spawn(pose);
                let part = world.get_mut(child).unwrap();
                part.collider = Some(collider);
                part.body = Some(body);
                part.velocity = velocity;
                // Pair opposite spins so a head-on hit also tumbles the pieces.
                part.velocity.angular += rotation * Vec3::new(sign(4), sign(1), sign(2)) * spread;
                // Opposite pieces cancel both spin-induced and separation velocities.
                part.velocity.linear +=
                    velocity.angular.cross(offset) + offset.normalize_or_zero() * spread;
                child
            });
            self.events.push(Fracture {
                center,
                source: id,
                pieces,
                impulse,
                tick,
            });
            false
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Body, Collider, PhysicsConfig, Transform};
    use glam::Quat;

    fn block(sim: &mut Engine, x: f32) -> EntityId {
        let id = sim.spawn(Transform::from_position(Vec3::X * x));
        let e = sim.world_mut().get_mut(id).unwrap();
        e.body = Some(Body::dynamic(16.));
        e.collider = Some(Collider {
            shape: Shape::Obb {
                half: Vec3::splat(0.5),
                rotation: Quat::IDENTITY,
            },
            ..Collider::aabb(Vec3::splat(0.5))
        });
        id
    }

    #[test]
    fn one_break_conserves_mass_and_linear_momentum() {
        let mut sim = Engine::new(Default::default());
        sim.set_physics_config(PhysicsConfig {
            gravity: Vec3::ZERO,
            ..Default::default()
        });
        let id = block(&mut sim, 0.);
        assert!(!sim.set_breakable(id, f32::NAN));
        assert!(sim.set_breakable(id, 20.));
        sim.apply_impulse(id, Vec3::X * 19.);
        sim.step();
        assert!(sim.fractures().is_empty());
        let before = sim.world().get(id).unwrap().velocity.linear;
        sim.apply_impulse_at(id, Vec3::Z * 20., Vec3::X);
        sim.apply_impulse(id, Vec3::Z * 21.);
        sim.step();
        assert!(!sim.world().contains(id));
        assert_eq!(sim.fractures().len(), 1);
        assert_eq!(sim.fractures()[0].impulse, 21.);
        let mut mass = 0.;
        let mut momentum = Vec3::ZERO;
        for &piece in &sim.fractures()[0].pieces {
            let e = sim.world().get(piece).unwrap();
            let m = e.body.unwrap().mass;
            mass += m;
            momentum += m * e.velocity.linear;
        }
        assert_eq!(mass, 16.);
        assert!((momentum - before * mass - Vec3::Z * 41.).length() < 1e-4);
    }

    #[test]
    fn reservations_bound_simultaneous_fractures_until_reset() {
        let mut sim = Engine::new(Default::default());
        for i in 0..=MAX_BREAKS {
            let id = block(&mut sim, i as f32 * 3.);
            assert_eq!(sim.set_breakable(id, 1.), i < MAX_BREAKS);
            sim.apply_impulse(id, Vec3::Y);
        }
        sim.step();
        assert_eq!(sim.world().len(), 8 * MAX_BREAKS + 1);
        sim.reset();
        assert!(sim.fractures().is_empty());
        let id = block(&mut sim, 0.);
        assert!(sim.set_breakable(id, 1.));
    }
}
