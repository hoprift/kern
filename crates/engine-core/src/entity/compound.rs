//! Box assemblies share one pose and a mass-weighted centre of mass.
//! Child axes are parallel in local space. The broad phase uses a conservative OBB.
use crate::{Collider, Entity, Shape, hash::Fnv1a};
use glam::{Mat3, Quat, Vec3};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BoxPart {
    pub center: Vec3,
    pub half: Vec3,
    pub weight: f32,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Compound {
    parts: Box<[BoxPart]>,
    pub inverse: Mat3,
}

impl Entity {
    /// Fit a dynamic body once, before simulation. Returns the local offset
    /// to subtract from visual children. Body mass is distributed by weight.
    pub fn fit_boxes(&mut self, parts: &[BoxPart]) -> Option<Vec3> {
        if !(2..=16).contains(&parts.len())
            || self.compound.is_some()
            || self.vehicle.is_some()
            || self.character.is_some()
            || self.player.is_some()
            || self.break_limit.is_some()
            || self.body?.inv_mass() <= 0.
            || !self.transform.rotation.is_normalized()
            || parts.iter().any(|b| {
                !b.center.is_finite()
                    || !b.half.is_finite()
                    || b.half.min_element() <= 0.
                    || !b.weight.is_finite()
                    || b.weight <= 0.
            })
        {
            return None;
        }
        let mass = parts.iter().map(|p| p.weight).sum::<f32>();
        let center = parts.iter().map(|p| p.center * p.weight).sum::<Vec3>() / mass;
        let mut parts = parts.to_vec().into_boxed_slice();
        let mut half = Vec3::ZERO;
        let mut inertia = Mat3::ZERO;
        for b in &mut parts {
            b.center -= center;
            half = half.max(b.center.abs() + b.half);
            let d = b.center;
            let h = b.half * b.half;
            let moment = (Vec3::splat(h.element_sum()) - h) / 3.;
            let shift = Mat3::from_diagonal(Vec3::splat(d.length_squared()))
                - Mat3::from_cols(d * d.x, d * d.y, d * d.z);
            inertia += (Mat3::from_diagonal(moment) + shift) * (b.weight / mass);
        }
        let rotation = self.transform.rotation;
        let position = self.transform.position + rotation * center;
        if !half.is_finite() || !position.is_finite() || !inertia.determinant().is_normal() {
            return None;
        }
        let inverse = inertia.inverse();
        if !inverse.is_finite() {
            return None;
        }
        self.teleport(crate::Transform {
            position,
            ..self.transform
        });
        self.collider = Some(Collider {
            shape: Shape::Obb { half, rotation },
            ..Collider::aabb(half)
        });
        self.compound = Some(Box::new(Compound { parts, inverse }));
        Some(center)
    }

    pub(crate) fn parts(&self, c: Collider) -> impl Iterator<Item = (Collider, Vec3)> + '_ {
        parts(self.compound.as_deref(), c, self.transform.rotation)
    }

    pub fn clear_compound(&mut self) {
        self.compound = None;
    }
}
pub(crate) fn parts(
    compound: Option<&Compound>,
    c: Collider,
    rotation: Quat,
) -> impl Iterator<Item = (Collider, Vec3)> {
    let children = compound.map_or(&[][..], |b| b.parts.as_ref());
    (0..children.len().max(1)).map(move |i| match children.get(i) {
        None => (c, Vec3::ZERO),
        Some(b) => (
            Collider {
                shape: Shape::Obb {
                    half: b.half,
                    rotation,
                },
                ..c
            },
            rotation * b.center,
        ),
    })
}
impl Compound {
    pub(crate) fn hash_into(&self, h: &mut Fnv1a) {
        h.write_u64(0x434f4d5000 + self.parts.len() as u64);
        for b in &self.parts {
            h.write_f32s(&b.center.to_array());
            h.write_f32s(&b.half.to_array());
            h.write_f32s(&[b.weight]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Body, Engine, StaticShape, Transform};
    #[test]
    fn weighted_boxes_use_parallel_axis_and_reject_invalid_parts() {
        let mut sim = Engine::new(Default::default());
        let id = sim.spawn(Transform::default());
        let e = sim.world_mut().get_mut(id).unwrap();
        e.body = Some(Body::dynamic(4.));
        let a = BoxPart {
            center: -Vec3::X,
            half: Vec3::splat(0.5),
            weight: 1.,
        };
        let b = BoxPart {
            center: Vec3::X,
            weight: 3.,
            ..a
        };
        assert_eq!(e.fit_boxes(&[a, BoxPart { weight: 0., ..b }]), None);
        assert!(e.collider.is_none());
        let p = e.fit_boxes(&[a, b]).unwrap();
        assert_eq!(p, Vec3::X * 0.5);
        assert!(sim.apply_impulse_at(id, Vec3::Z, p));
        assert_eq!(sim.world().get(id).unwrap().velocity.angular, Vec3::ZERO);
        assert!(sim.apply_impulse_at(id, Vec3::Z, p + Vec3::X));
        let w = sim.world().get(id).unwrap().velocity.angular.y;
        assert!((w + 1. / (4. * (0.75 + 1. / 6.))).abs() < 1e-5);
    }

    #[test]
    fn fast_box_clips_the_edge_even_when_the_centre_ray_misses() {
        for yaw in [0., 0.3] {
            let mut sim = Engine::new(Default::default());
            sim.add_static(StaticShape::Box {
                center: Vec3::new(0.7, 0., 0.),
                half: Vec3::new(0.3, 1., 0.01),
                yaw,
            });
            let id = sim.spawn(Transform::from_position(Vec3::new(0., 0., 4.7)));
            let e = sim.world_mut().get_mut(id).unwrap();
            e.body = Some(Body {
                restitution: 0.,
                gravity_scale: 0.,
                ..Body::dynamic(1.)
            });
            e.collider = Some(Collider::aabb(Vec3::new(0.6, 0.2, 0.1)));
            e.velocity.linear.z = -1800.;
            sim.step();
            assert!(sim.world().get(id).unwrap().transform.position.z > 0.);
        }
    }
}
