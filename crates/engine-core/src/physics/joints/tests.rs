use super::*;
use crate::{Body, Collider, Engine, Transform};

fn setup(kind: JointKind, hz: f64) -> (Engine, Joint) {
    let mut sim = Engine::new(Default::default());
    sim.set_tick_rate(hz);
    let mut spawn = |y, body| {
        let id = sim.spawn(Transform::from_position(Vec3::Y * y));
        let e = sim.world_mut().get_mut(id).unwrap();
        e.collider = Some(Collider::sphere(0.35));
        e.body = Some(body);
        id
    };
    let a = spawn(5., Body::fixed());
    let b = spawn(3., Body::dynamic(2.));
    let local_b = if matches!(kind, JointKind::Fixed | JointKind::Hinge { .. }) {
        Vec3::Y * 2.
    } else {
        Vec3::ZERO
    };
    (
        sim,
        Joint {
            a,
            b,
            local_a: Vec3::ZERO,
            local_b,
            kind,
            break_force: 0.,
        },
    )
}

#[test]
fn spring_settles_and_rope_does_not_push() {
    for hz in [60., 120.] {
        let (mut sim, j) = setup(
            JointKind::Spring {
                rest: 1.,
                stiffness: 80.,
                damping: 12.,
            },
            hz,
        );
        sim.add_joint(j).unwrap();
        for _ in 0..(hz * 5.) as usize {
            sim.step();
        }
        let state = sim.joints().next().unwrap();
        assert!((state.from.distance(state.to) - 1. - 19.62 / 80.).abs() < 0.015);
        let (mut sim, j) = setup(JointKind::Rope { max: 3. }, hz);
        sim.add_joint(j).unwrap();
        sim.step();
        assert_eq!(sim.joints().next().unwrap().force, Vec3::ZERO);
        for _ in 0..(hz * 2.) as usize {
            sim.step();
        }
        let state = sim.joints().next().unwrap();
        assert!((state.from.distance(state.to) - 3.).abs() < 0.015);
        assert!((state.force.y - 19.62).abs() < 0.1);
    }
}

#[test]
fn fixed_and_limited_hinge_react_to_off_center_loads() {
    for hz in [60., 120.] {
        for kind in [
            JointKind::Fixed,
            JointKind::Hinge {
                axis: Vec3::Z,
                min: -0.55,
                max: 0.55,
            },
        ] {
            let (mut sim, j) = setup(kind, hz);
            sim.add_joint(j).unwrap();
            sim.apply_impulse(j.b, Vec3::X * 12.);
            let mut max_angle = 0_f32;
            for _ in 0..(hz * 4.) as usize {
                sim.step();
                let state = sim.joints().next().unwrap();
                max_angle = max_angle.max(state.angle.abs());
                let b = sim.world().get(j.b).unwrap();
                assert!(b.transform.position.is_finite());
                if matches!(kind, JointKind::Fixed) {
                    assert!(state.from.distance(state.to) < 1e-5);
                    assert!(b.transform.rotation.angle_between(Quat::IDENTITY) < 0.001);
                }
            }
            let state = sim.joints().next().unwrap();
            assert!(state.from.distance(state.to) < 0.03);
            if matches!(kind, JointKind::Hinge { .. }) {
                assert!((0.5..0.66).contains(&max_angle), "{max_angle}");
            }
        }
    }
}

#[test]
fn two_dynamic_bodies_share_load_and_removal_cleans_up() {
    let (mut sim, j) = setup(JointKind::Distance { length: 2. }, 60.);
    sim.world_mut().get_mut(j.a).unwrap().body = Some(Body::dynamic(1.));
    let hash = sim.state_hash();
    assert!(sim.add_joint(Joint { a: j.b, ..j }).is_none());
    assert!(
        sim.add_joint(Joint {
            break_force: f32::NAN,
            ..j
        })
        .is_none()
    );
    assert!(
        sim.add_joint(Joint {
            kind: JointKind::Rope { max: -1. },
            ..j
        })
        .is_none()
    );
    assert_eq!(hash, sim.state_hash());
    let id = sim.add_joint(j).unwrap();
    assert_ne!(hash, sim.state_hash());
    sim.apply_impulse(j.b, Vec3::Y * 6.);
    for _ in 0..30 {
        sim.step();
    }
    let a = sim.world().get(j.a).unwrap();
    let b = sim.world().get(j.b).unwrap();
    assert!((a.transform.position.distance(b.transform.position) - 2.).abs() < 0.001);
    assert!((a.velocity.linear.y + 2. * b.velocity.linear.y - 6. + 3. * 9.81 * 0.5).abs() < 0.001);
    assert!(sim.remove_joint(id));
    assert!(!sim.remove_joint(id));
    sim.add_joint(j).unwrap();
    sim.despawn(j.a);
    assert_eq!(sim.joints().len(), 0);
}

#[test]
fn broken_link_does_not_reconnect_and_reset_restarts_ids() {
    let (mut sim, mut j) = setup(JointKind::Rope { max: 2. }, 60.);
    j.break_force = 100.;
    assert_eq!(sim.add_joint(j), Some(1));
    sim.apply_impulse(j.b, -Vec3::Y * 10.);
    for _ in 0..30 {
        sim.step();
    }
    let link = sim.joints().next().unwrap();
    assert!(link.broken && link.force.length() > j.break_force);
    assert!(link.from.distance(link.to) > 4.);
    sim.reset();
    assert_eq!(sim.joints().len(), 0);
}
