//! Bound corner motion between static collision tests for spinning boxes.
use crate::{
    Collider, Entity, Shape, StaticColliders,
    collision::contact,
    physics::{ContactSample, anchor},
};
use glam::{Quat, Vec3};

pub(super) fn steps(half: Vec3, spin: Vec3, dt: f32, size: f32) -> u32 {
    let arc = half.length() * spin.length() * dt;
    ((arc / (0.5 * size).max(0.001)).ceil() as u32).clamp(1, 128)
}

pub(super) fn advance(
    entity: &mut Entity,
    collider: Collider,
    statics: &StaticColliders,
    scratch: &mut Vec<u32>,
    dt: f32,
    trace: Option<&mut Vec<ContactSample>>,
) -> u32 {
    let start = entity.transform.rotation;
    let spin = entity.velocity.angular;
    let center = entity.transform.position;
    let pose = |t: f32| (Quat::from_scaled_axis(spin * (dt * t)) * start).normalize();
    let parts = |rotation| {
        let mut c = collider;
        if let Shape::Obb { rotation: q, .. } = &mut c.shape {
            *q = rotation;
        }
        crate::entity::compound::parts(entity.compound.as_deref(), c, rotation)
    };
    let mut obstruction = |t: f32| {
        for ((part, offset), (old, old_offset)) in parts(pose(t)).zip(parts(start)) {
            let mut sample = None;
            statics.gather_with(&part, center + offset, 0., scratch, |hit, _, shape| {
                // Existing support (e.g. a floor during yaw) must not lock rotation.
                let Some(obstacle) = shape else { return };
                let prior =
                    contact(old.shape, center + old_offset, obstacle).map_or(0., |c| c.depth);
                if hit.depth > prior + 1e-6 {
                    sample = Some(ContactSample {
                        point: anchor(part.shape, center + offset, hit.normal, shape),
                        normal: hit.normal,
                        // Angular stop only, no linear impulse.
                        impulse: Vec3::ZERO,
                    });
                }
            });
            if sample.is_some() {
                return sample;
            }
        }
        None
    };
    if let Some(mut sample) = obstruction(1.) {
        let (mut lo, mut hi) = (0., 1.);
        for _ in 0..10 {
            let mid = (lo + hi) * 0.5;
            if let Some(hit) = obstruction(mid) {
                hi = mid;
                sample = hit;
            } else {
                lo = mid;
            }
        }
        entity.transform.rotation = pose(lo);
        entity.velocity.angular = Vec3::ZERO;
        if let Some(samples) = trace {
            samples.push(sample);
        }
        1
    } else {
        entity.transform.rotation = pose(1.);
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Engine, StaticShape, Transform, entity::compound::BoxPart, physics::Body};

    #[test]
    fn spinning_compound_checks_offsets_and_keeps_its_opening() {
        for (z, blocked) in [(-1., true), (0., false)] {
            let mut e = Engine::new(Default::default());
            e.add_static(StaticShape::Box {
                center: Vec3::new(-z, 0., z),
                half: Vec3::splat(0.08),
                yaw: 0.,
            });
            let id = e.spawn(Transform::from_position(Vec3::ZERO));
            let body = e.world_mut().get_mut(id).unwrap();
            body.body = Some(Body {
                gravity_scale: 0.,
                ..Body::dynamic(1.)
            });
            body.fit_boxes(&[-1.42, 1.42].map(|x| BoxPart {
                center: Vec3::X * x,
                half: Vec3::splat(0.15),
                weight: 1.,
            }))
            .unwrap();
            body.velocity.angular = Vec3::Y * std::f32::consts::FRAC_PI_2 * 60.;
            e.step();
            let body = e.world().get(id).unwrap();
            assert_eq!(body.velocity.angular == Vec3::ZERO, blocked);
            assert!(body.transform.rotation.is_normalized());
            let Shape::Obb { rotation, .. } = body.collider.unwrap().shape else {
                panic!()
            };
            assert_eq!(rotation, body.transform.rotation);
            assert_eq!(body.transform.position, Vec3::ZERO);
        }
    }
}
