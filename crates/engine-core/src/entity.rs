pub mod compound;
use crate::collision::Collider;
use crate::components::{PlayerController, Transform, Velocity};
use crate::vehicle::Vehicle;

/// Unique entity handle. IDs start at 1 and are never reused until
/// [`crate::World::clear`]; `0` is free to mean "no entity" in frontends.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct EntityId(u32);

impl EntityId {
    pub const fn to_bits(self) -> u32 {
        self.0
    }

    pub const fn from_bits(bits: u32) -> Self {
        Self(bits)
    }
}

/// An entity with its components.
///
/// Phase 1 keeps components as plain fields (optional ones as `Option`).
/// A real ECS can replace this once games need many component types.
#[derive(Debug, Clone, PartialEq)]
pub struct Entity {
    id: EntityId,
    pub transform: Transform,
    pub velocity: Velocity,
    pub player: Option<PlayerController>,
    pub vehicle: Option<Vehicle>,
    pub(crate) car_spawn: Option<(glam::Vec3, f32)>,
    pub(crate) compound: Option<Box<compound::Compound>>,
    pub collider: Option<Collider>,
    /// Rigid body (dynamic physics between entities, see `physics`).
    pub body: Option<crate::components::Body>,
    /// Kinematic character controller (see `controller`).
    pub character: Option<crate::controller::Character>,
    /// Transform at the start of the last tick, for render interpolation.
    pub(crate) previous_transform: Transform,
    pub(crate) idle: u8,
    pub(crate) break_limit: Option<f32>,
    pub(crate) impact: f32,
}

impl Entity {
    pub(crate) fn new(id: EntityId, transform: Transform) -> Self {
        Self {
            id,
            transform,
            velocity: Velocity::default(),
            player: None,
            vehicle: None,
            car_spawn: None,
            compound: None,
            collider: None,
            body: None,
            character: None,
            previous_transform: transform,
            idle: 0,
            break_limit: None,
            impact: 0.,
        }
    }

    pub fn id(&self) -> EntityId {
        self.id
    }

    pub(crate) fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        let t = &self.transform;
        let v = &self.velocity;
        h.write_u64(u64::from(self.id.0));
        self.hash_activity(h);
        h.write_f32s(&t.position.to_array());
        h.write_f32s(&t.rotation.to_array());
        h.write_f32s(&t.scale.to_array());
        h.write_f32s(&v.linear.to_array());
        h.write_f32s(&v.angular.to_array());
        self.hash_vehicle(h);
        self.hash_player(h);
        self.hash_compound(h);
        self.hash_collider(h);
        self.hash_body(h);
        self.hash_character(h);
    }

    /// Independent fingerprints in replay diagnostic order. Motion is compared directly.
    pub fn component_hashes(&self) -> [u64; 7] {
        [
            Self::hash_activity,
            Self::hash_vehicle,
            Self::hash_player,
            Self::hash_compound,
            Self::hash_collider,
            Self::hash_body,
            Self::hash_character,
        ]
        .map(|write| {
            let mut h = crate::hash::Fnv1a::new();
            write(self, &mut h);
            h.finish()
        })
    }

    fn hash_activity(&self, h: &mut crate::hash::Fnv1a) {
        if let Some(limit) = self.break_limit {
            h.write_u64(0x425245414b);
            h.write_f32s(&[limit, self.impact]);
        }
        if self.idle > 0 {
            h.write_u64(0x49440000 + u64::from(self.idle));
        }
    }

    fn hash_vehicle(&self, h: &mut crate::hash::Fnv1a) {
        if let Some(vehicle) = &self.vehicle {
            let s = vehicle.state;
            h.write_f32s(&[s.yaw, s.steer, s.yaw_rate, s.forward_speed, s.lateral_speed]);
            h.write_u64(u64::from(s.drifting));
            if let Some(chassis) = vehicle.suspension {
                h.write_u64(0x574845454c);
                h.write_f32s(&chassis.packet());
            }
            h.write_f32s(&vehicle.params.to_array());
        }
    }

    fn hash_player(&self, h: &mut crate::hash::Fnv1a) {
        if let Some(player) = &self.player {
            h.write_u64(1);
            h.write_f32s(&[player.speed]);
        }
    }

    fn hash_compound(&self, h: &mut crate::hash::Fnv1a) {
        if let Some(compound) = &self.compound {
            compound.hash_into(h);
        }
    }

    fn hash_collider(&self, h: &mut crate::hash::Fnv1a) {
        if let Some(c) = &self.collider {
            c.hash_into(h);
        }
    }

    fn hash_body(&self, h: &mut crate::hash::Fnv1a) {
        if let Some(b) = &self.body {
            b.hash_into(h);
        }
    }

    fn hash_character(&self, h: &mut crate::hash::Fnv1a) {
        if let Some(c) = &self.character {
            c.hash_into(h);
        }
    }

    /// Moves the entity without interpolating from the old place.
    pub fn teleport(&mut self, transform: Transform) {
        self.idle = 0;
        self.transform = transform;
        self.previous_transform = transform;
    }

    /// Transform blended between the previous and the current tick.
    pub fn interpolated_transform(&self, alpha: f32) -> Transform {
        self.previous_transform.lerp(&self.transform, alpha)
    }
}
