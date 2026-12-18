//! Controller contacts with physical props. Character feet are not body centres.
use crate::{
    Body, Entity, EntityId, Shape, StaticColliders, StaticShape,
    collision::contact,
    controller::{ControllerScratch, correct_against_map},
};
use glam::Vec3;

/// Yaw lever and angular velocity change per unit normal impulse.
/// A capsule hits along its centre line. For a flat bumper use the
/// midpoint of the two faces' overlapping projections on the tangent.
pub(crate) fn yaw_contact(prop: &Entity, actor: &Entity, normal: Vec3) -> (f32, f32) {
    let (Some(body), Some(collider)) = (prop.body, prop.collider) else {
        return (0., 0.);
    };
    let Shape::Obb { half, rotation } = collider.shape else {
        return (0., 0.);
    };
    if body.inv_mass() == 0.
        || collider.planar
        || prop.vehicle.is_some()
        || prop.character.is_some()
    {
        return (0., 0.);
    }
    let tangent = normal.cross(Vec3::Y);
    let mut arm = (actor.transform.position - prop.transform.position).dot(tangent);
    if actor.vehicle.is_some()
        && let Some(Shape::Obb {
            half: h,
            rotation: r,
        }) = actor.collider.map(|c| c.shape)
    {
        let a = (r.conjugate() * tangent).abs().dot(h);
        let b = (rotation.conjugate() * tangent).abs().dot(half);
        arm = ((arm - a).max(-b) + (arm + a).min(b)) * 0.5;
    }
    let gain = if let Some(b) = &prop.compound {
        let local = rotation.conjugate() * Vec3::Y;
        arm * body.inv_mass() * local.dot(b.inverse * local)
    } else {
        arm * 3. * body.inv_mass() / (half.x * half.x + half.z * half.z)
    };
    if gain.is_finite() && (gain * arm).is_finite() {
        (arm, gain)
    } else {
        (0., 0.)
    }
}

pub(crate) fn obstacle(shape: Shape, center: Vec3) -> StaticShape {
    match shape {
        Shape::Sphere { radius } => StaticShape::Sphere { center, radius },
        Shape::Aabb { half } => StaticShape::Box {
            center,
            half,
            yaw: 0.,
        },
        Shape::Obb { half, rotation } => StaticShape::OrientedBox {
            center,
            half,
            rotation,
        },
    }
}

// A kinematic deck transports a foot point by its actual rigid transform.
// Recompute support each tick so walking off, jumping and despawning detach.
fn deck(
    actor: &mut Entity,
    prop: &Entity,
    statics: &StaticColliders,
    scratch: &mut ControllerScratch,
) -> bool {
    let (half, old, new) = match prop.collider.unwrap().shape {
        Shape::Aabb { half } => (half, glam::Quat::IDENTITY, glam::Quat::IDENTITY),
        Shape::Obb { half, rotation } => (half, prop.previous_transform.rotation, rotation),
        _ => return false,
    };
    let up = new * Vec3::Y;
    let slope = actor
        .character
        .unwrap()
        .config
        .max_slope_deg
        .to_radians()
        .cos();
    if up.y < slope || (old * Vec3::Y).y < slope {
        return false;
    }
    let ch = actor.character.as_mut().unwrap();
    if ch.state.jumped || actor.velocity.linear.y > 0. {
        return false;
    }
    let prev = prop.previous_transform.position;
    let local = old.conjugate() * (actor.previous_transform.position - prev);
    let within = |p: Vec3| p.x.abs() <= half.x && p.z.abs() <= half.z;
    let carried = (local.y - half.y).abs() < 0.002 && within(local);
    let offset = if carried {
        prop.transform.position + new * local - actor.previous_transform.position
    } else {
        Vec3::ZERO
    };
    let target = actor.transform.position + offset;
    let height = prop.transform.position.y
        + (half.y
            - (target.x - prop.transform.position.x) * up.x
            - (target.z - prop.transform.position.z) * up.z)
            / up.y;
    let next = new.conjugate() * (Vec3::new(target.x, height, target.z) - prop.transform.position);
    if !within(next)
        || local.y < half.y - 0.002
        || target.y
            > height
                + if carried {
                    ch.config.ground_snap
                } else {
                    0.002
                }
    {
        return false;
    }
    actor.transform.position = target;
    actor.transform.position.y = height;
    actor.velocity.linear.y = 0.;
    ch.state.velocity = actor.velocity.linear;
    ch.state.grounded = true;
    ch.state.ground_normal = up;
    ch.state.air_time = 0.;
    ch.state.landed = !carried;
    correct_against_map(actor, statics, scratch);
    true
}

// Use the closest point of the upright capsule segment for a sphere.
// Sample boxes the same way as the character's static contacts.
fn resolve(
    actor: &mut Entity,
    prop: &mut Entity,
    statics: &StaticColliders,
    scratch: &mut ControllerScratch,
) -> bool {
    let (Some(mut ch), Some(body), Some(collider)) = (actor.character, prop.body, prop.collider)
    else {
        return false;
    };
    let player = actor.body.unwrap_or_else(|| Body::dynamic(80.));
    if prop.character.is_some() || player.trigger || body.trigger || !player.collides_with(&body) {
        return false;
    }
    if body.kind == crate::BodyKind::Kinematic && deck(actor, prop, statics, scratch) {
        return true;
    }
    let p = actor.transform.position;
    let q = prop.transform.position;
    let radius = ch.config.radius;
    let h = ch.current_height();
    let bounds = collider.bounds(q);
    if p.y > bounds.max.y || p.y + h < bounds.min.y {
        return false;
    }
    let mut normal;
    let depth;
    if let Shape::Sphere { radius: r } = collider.shape {
        let mut d = p - q;
        d.y = q.y.clamp(p.y + radius, p.y + h - radius) - q.y;
        if collider.planar {
            d.y = 0.;
        }
        let mut dist = d.length();
        normal = d.try_normalize().unwrap_or(Vec3::X);
        let extent = r + radius;
        // A fast planar actor can cross the complete footprint in a tick.
        if collider.planar {
            let from = (actor.previous_transform.position - prop.previous_transform.position)
                * Vec3::new(1., 0., 1.);
            let travel = d - from;
            let a = travel.length_squared();
            let b = from.dot(travel);
            let c = from.length_squared() - extent * extent;
            let disc = b * b - a * c;
            if c >= 0. && a > 1e-8 && b < 0. && disc >= 0. {
                let t = (-b - disc.sqrt()) / a;
                if (0.0..=1.0).contains(&t) {
                    normal = (from + travel * t).normalize_or_zero();
                    dist = d.dot(normal);
                }
            }
        }
        depth = extent - dist;
        if depth <= 0. {
            return false;
        }
    } else {
        let span = h - 2. * radius;
        let steps = ((span / radius).ceil() as usize).clamp(1, 32);
        let Some(hit) = prop
            .parts(collider)
            .flat_map(|(part, offset)| {
                let shape = obstacle(part.shape, q + offset);
                (0..=steps).filter_map(move |i| {
                    contact(
                        Shape::Sphere { radius },
                        p + Vec3::Y * (radius + span * i as f32 / steps as f32),
                        &shape,
                    )
                })
            })
            .max_by(|a, b| a.depth.total_cmp(&b.depth))
        else {
            return false;
        };
        normal = hit.normal;
        depth = hit.depth;
    }
    let a = player.inv_mass();
    let b = body.inv_mass();
    if a + b <= 0. {
        return false;
    }
    let relative = actor.velocity.linear - prop.velocity.linear;
    let (arm, gain) = yaw_contact(prop, actor, normal);
    let approach = relative.dot(normal) - arm * prop.velocity.angular.y;
    let impulse = -(1. + if approach < -1. { body.restitution } else { 0. }) * approach.min(0.)
        / (a + b + arm * gain);
    actor.velocity.linear += normal * (impulse * a);
    prop.velocity.linear -= normal * (impulse * b);
    prop.velocity.angular.y -= impulse * gain;
    prop.record_hit(impulse);
    if impulse > 0. && b > 0. {
        prop.idle = 0;
    }
    actor.transform.position += normal * (depth * a / (a + b));
    prop.transform.position -= normal * (depth * b / (a + b));
    ch.state.velocity = actor.velocity.linear;
    actor.character = Some(ch);
    correct_against_map(actor, statics, scratch);
    true
}

pub(crate) fn contacts(
    entities: &mut [Entity],
    skip: Option<EntityId>,
    statics: &StaticColliders,
    scratch: &mut ControllerScratch,
) -> u32 {
    let mut count = 0;
    for i in 0..entities.len() {
        if entities[i].character.is_none() || Some(entities[i].id()) == skip {
            continue;
        }
        let (left, right) = entities.split_at_mut(i);
        let (actor, right) = right.split_first_mut().unwrap();
        for prop in left.iter_mut().chain(right) {
            count += u32::from(resolve(actor, prop, statics, scratch));
        }
    }
    count
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Collider, Engine, Transform};
    #[test]
    fn surface_changes_rebound_and_tangential_speed() {
        fn run(friction: f32, bounce: f32) -> Vec3 {
            let mut e = Engine::new(Default::default());
            let floor = e
                .add_static(StaticShape::Box {
                    center: -Vec3::Y,
                    half: Vec3::new(9., 1., 9.),
                    yaw: 0.,
                })
                .unwrap();
            let hash = e.state_hash();
            assert!(!e.set_static_material(floor, f32::NAN, bounce));
            assert_eq!(hash, e.state_hash());
            assert!(e.set_static_material(floor, friction, bounce));
            assert_ne!(hash, e.state_hash());
            let ball = e.spawn(Transform::from_position(Vec3::Y * 0.52));
            let b = e.world_mut().get_mut(ball).unwrap();
            b.collider = Some(Collider::sphere(0.5));
            b.body = Some(Body {
                gravity_scale: 0.,
                friction: 1.,
                restitution: 0.,
                ..Body::dynamic(1.)
            });
            b.velocity.linear = Vec3::new(3., -4., 0.);
            e.step();
            e.world().get(ball).unwrap().velocity.linear
        }
        let ice = run(0., 0.);
        let rubber = run(1., 0.8);
        assert!(ice.x > rubber.x && ice.y.abs() < 0.001 && (rubber.y - 3.2).abs() < 0.001);
    }
    #[test]
    fn riding_rotating_lift_then_jumping() {
        let mut e = Engine::new(Default::default());
        let id = e
            .spawn_character(Vec3::new(1., 1., 0.), 0., Default::default())
            .unwrap();
        let lift = e.spawn(Transform::from_position(Vec3::Y * 0.5));
        let b = e.world_mut().get_mut(lift).unwrap();
        let half = Vec3::new(3., 0.5, 3.);
        b.collider = Some(Collider {
            shape: Shape::Obb {
                half,
                rotation: glam::Quat::IDENTITY,
            },
            ..Collider::aabb(half)
        });
        b.body = Some(Body::kinematic());
        b.velocity.linear = Vec3::new(2., -1., 0.);
        b.velocity.angular = Vec3::Y * std::f32::consts::FRAC_PI_2;
        for _ in 0..60 {
            e.step();
        }
        let a = e.world().get(id).unwrap();
        assert!(a.transform.position.distance(Vec3::new(2., 0., -1.)) < 0.001);
        assert!(a.character.unwrap().state.grounded);
        e.set_input(crate::InputState::with_actions(
            glam::Vec2::ZERO,
            crate::InputState::ACTION_JUMP,
        ));
        e.step();
        let a = e.world().get(id).unwrap();
        assert!(a.transform.position.y > 0.05 && !a.character.unwrap().state.grounded);
    }
    #[test]
    fn obb_follows_spin_and_sat_rejects_empty_corners() {
        let half = Vec3::new(2., 0.2, 0.2);
        let rotation = glam::Quat::from_rotation_y(std::f32::consts::FRAC_PI_4);
        let shape = Shape::Obb { half, rotation };
        let other = |offset| StaticShape::OrientedBox {
            center: rotation * Vec3::Z * offset,
            half,
            rotation,
        };
        assert!(contact(shape, Vec3::ZERO, &other(0.6)).is_none());
        let hit = contact(shape, Vec3::ZERO, &other(0.25)).unwrap();
        assert!((hit.depth - 0.15).abs() < 1e-5);
        let mut e = Engine::new(Default::default());
        let id = e.spawn(Transform {
            rotation,
            ..Default::default()
        });
        let b = e.world_mut().get_mut(id).unwrap();
        b.body = Some(Body::kinematic());
        b.collider = Some(Collider {
            shape,
            ..Collider::aabb(half)
        });
        b.velocity.angular = Vec3::Y * std::f32::consts::FRAC_PI_4;
        for _ in 0..60 {
            e.step();
        }
        let b = e.world().get(id).unwrap();
        let bounds = b.collider.unwrap().bounds(Vec3::ZERO);
        assert!(bounds.half().x < 0.201 && bounds.half().z > 1.999);
    }
    #[test]
    fn off_center_and_continuous_loads() {
        for hz in [60, 120] {
            let mut e = Engine::new(crate::EngineConfig {
                fixed_dt: 1. / hz as f64,
                ..Default::default()
            });
            let id = e.spawn(Transform::IDENTITY);
            let b = e.world_mut().get_mut(id).unwrap();
            b.body = Some(Body {
                gravity_scale: 0.,
                ..Body::dynamic(2.)
            });
            b.collider = Some(Collider::aabb(Vec3::ONE));
            assert!(!e.apply_impulse_at(id, Vec3::NAN, Vec3::Y));
            assert!(e.apply_impulse_at(id, Vec3::X * 2., Vec3::Y));
            assert!((e.world().get(id).unwrap().velocity.angular.z + 1.5).abs() < 1e-5);
            for _ in 0..hz {
                let center = e.world().get(id).unwrap().transform.position;
                assert!(e.apply_force_at(id, Vec3::X * 2., center));
                e.step();
            }
            assert!((e.world().get(id).unwrap().velocity.linear.x - 2.).abs() < 1e-4);
        }
    }
    #[test]
    fn fast_planar_body_cannot_cross_character_and_masks_apply() {
        for masked in [false, true] {
            let mut e = Engine::new(Default::default());
            let player = e
                .spawn_character(Vec3::ZERO, 0., Default::default())
                .unwrap();
            let car = e.spawn(Transform::from_position(Vec3::new(-3., 0.5, 0.)));
            let v = e.world_mut().get_mut(car).unwrap();
            v.body = Some(Body {
                mask: if masked { 0 } else { 1 },
                gravity_scale: 0.,
                ..Body::dynamic(1200.)
            });
            v.collider = Some(Collider {
                planar: true,
                ..Collider::sphere(1.)
            });
            v.velocity.linear.x = 360.;
            e.step();
            let p = e.world().get(player).unwrap();
            let v = e.world().get(car).unwrap();
            if masked {
                assert_eq!(p.transform.position.x, 0.)
            } else {
                assert!(p.transform.position.x - v.transform.position.x > 1.349);
                assert!(p.velocity.linear.x > 0.);
                assert!(
                    (v.velocity.linear.x * 1200. + p.velocity.linear.x * 80. - 432000.).abs() < 0.1
                );
            }
        }
    }
}
