use glam::{Quat, Vec3};

/// Position, rotation and scale of an entity in world space.
///
/// Coordinate system: right-handed, Y up (same as Three.js and glTF).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Transform {
    pub position: Vec3,
    pub rotation: Quat,
    pub scale: Vec3,
}

impl Transform {
    pub const IDENTITY: Self = Self {
        position: Vec3::ZERO,
        rotation: Quat::IDENTITY,
        scale: Vec3::ONE,
    };

    pub fn from_position(position: Vec3) -> Self {
        Self {
            position,
            ..Self::IDENTITY
        }
    }

    pub fn with_scale(mut self, scale: Vec3) -> Self {
        self.scale = scale;
        self
    }

    /// Blends two transforms (`t = 0` → `self`, `t = 1` → `other`).
    /// Used to render smoothly between two fixed simulation ticks.
    /// Rotation uses normalised lerp (shortest path): between two ticks the
    /// angle is small, where nlerp matches slerp closely and is cheaper.
    /// Rendering only – never feeds back into the simulation.
    pub fn lerp(&self, other: &Self, t: f32) -> Self {
        Self {
            position: self.position.lerp(other.position, t),
            rotation: self.rotation.lerp(other.rotation, t),
            scale: self.scale.lerp(other.scale, t),
        }
    }
}

impl Default for Transform {
    fn default() -> Self {
        Self::IDENTITY
    }
}

/// Linear velocity in units per second and angular velocity as a scaled
/// rotation axis in radians per second.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Velocity {
    pub linear: Vec3,
    pub angular: Vec3,
}

/// Marks an entity as driven by [`crate::InputState`].
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlayerController {
    /// Movement speed in units per second at full input.
    pub speed: f32,
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Quat;

    #[test]
    fn lerp_rotation_is_close_to_slerp_for_tick_sized_steps() {
        // 0.25 rad per tick ≈ 860°/s at 60 Hz – far beyond any vehicle.
        let a = Transform {
            rotation: Quat::from_rotation_y(0.3),
            ..Transform::IDENTITY
        };
        let b = Transform {
            rotation: Quat::from_rotation_y(0.55),
            ..Transform::IDENTITY
        };
        for i in 0..=10 {
            let t = i as f32 / 10.0;
            let n = a.lerp(&b, t).rotation;
            let s = a.rotation.slerp(b.rotation, t);
            assert!(n.angle_between(s) < 1e-3, "t={t}");
            assert!((n.length() - 1.0).abs() < 1e-5);
        }
        // Shortest path even when the quaternions have opposite signs.
        let c = Transform {
            rotation: -b.rotation,
            ..Transform::IDENTITY
        };
        let half = a.lerp(&c, 0.5).rotation;
        assert!(half.angle_between(a.rotation.slerp(b.rotation, 0.5)) < 1e-3);
    }
}

/// How a body takes part in the simulation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BodyKind {
    /// Moved by forces and contacts.
    Dynamic,
    /// Moved only by its velocity; pushes dynamic bodies (infinite mass).
    Kinematic,
    /// Never moves; collides with dynamic bodies (infinite mass).
    Static,
}

/// Rigid body component. Needs a [`crate::Collider`] on the same entity.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Body {
    pub kind: BodyKind,
    /// kg, > 0 for dynamic bodies.
    pub mass: f32,
    /// Coulomb friction coefficient (pairs use the geometric mean).
    pub friction: f32,
    /// Bounciness; pairs use the larger value.
    pub restitution: f32,
    /// Multiplier of [`PhysicsConfig::gravity`] (0 for ground vehicles).
    pub gravity_scale: f32,
    /// Linear damping per second (0 = none).
    pub damping: f32,
    /// Collision layer bits of this body.
    pub layer: u32,
    /// Layers this body collides with. A pair collides only if each
    /// body's layer is in the other's mask.
    pub mask: u32,
    /// Trigger: reports enter/exit events, no physical response.
    pub trigger: bool,
}

impl Body {
    pub fn dynamic(mass: f32) -> Self {
        Self {
            kind: BodyKind::Dynamic,
            mass,
            friction: 0.5,
            restitution: 0.2,
            gravity_scale: 1.0,
            damping: 0.0,
            layer: 1,
            mask: u32::MAX,
            trigger: false,
        }
    }

    pub fn fixed() -> Self {
        Self {
            kind: BodyKind::Static,
            mass: 0.0,
            ..Self::dynamic(1.0)
        }
    }

    pub fn kinematic() -> Self {
        Self {
            kind: BodyKind::Kinematic,
            mass: 0.0,
            ..Self::dynamic(1.0)
        }
    }

    pub fn inv_mass(&self) -> f32 {
        if self.kind == BodyKind::Dynamic && self.mass > 0.0 {
            1.0 / self.mass
        } else {
            0.0
        }
    }

    pub fn is_valid(&self) -> bool {
        let finite = [
            self.mass,
            self.friction,
            self.restitution,
            self.gravity_scale,
            self.damping,
        ]
        .iter()
        .all(|v| v.is_finite());
        finite
            && self.friction >= 0.0
            && (0.0..=1.0).contains(&self.restitution)
            && self.damping >= 0.0
            && (self.kind != BodyKind::Dynamic || self.mass > 0.0)
    }

    pub fn collides_with(&self, other: &Body) -> bool {
        self.layer & other.mask != 0 && other.layer & self.mask != 0
    }

    pub(crate) fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        h.write_u64(0xB0D7);
        h.write_u64(self.kind as u64);
        h.write_f32s(&[
            self.mass,
            self.friction,
            self.restitution,
            self.gravity_scale,
            self.damping,
        ]);
        h.write_u64(u64::from(self.layer) << 32 | u64::from(self.mask));
        h.write_u64(u64::from(self.trigger));
    }
}
