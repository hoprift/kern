use super::*;

#[test]
fn rounded_corner_and_rotated_faces() {
    let target = StaticShape::Box {
        center: Vec3::ZERO,
        half: Vec3::ONE,
        yaw: 0.,
    };
    let p = Vec3::new(-4., 1.4, 0.);
    let (t, x, n) = cast(p, Vec3::X, 6., Probe::Sphere(0.5), &target).unwrap();
    assert!((t - 2.7).abs() < 0.0001);
    assert!(x.distance(Vec3::new(-1., 1., 0.)) < 0.0001);
    assert!(n.distance(Vec3::new(-0.6, 0.8, 0.)) < 0.0001);
    assert!(cast(p, Vec3::X, 2.65, Probe::Sphere(0.5), &target).is_none());
    let rot = Quat::from_rotation_y(0.7);
    let s = StaticShape::OrientedBox {
        center: Vec3::ZERO,
        half: Vec3::ONE,
        rotation: rot,
    };
    let d = rot * Vec3::X;
    let (t, x, n) = cast(-4. * d, d, 4., Probe::Box(Vec3::splat(0.5)), &s).unwrap();
    assert!((t - (3. - 0.5 * d.abs().element_sum())).abs() < 1e-4);
    assert!(n.distance(-d) < 1e-5);
    assert!((x.dot(n) - 1.).abs() < 1e-4);
}

#[test]
fn start_inside_and_parallel_miss() {
    let shape = StaticShape::Box {
        center: Vec3::ZERO,
        half: Vec3::ONE,
        yaw: 0.,
    };
    for probe in [Probe::Ray, Probe::Sphere(0.5), Probe::Box(Vec3::splat(0.5))] {
        let (t, _, normal) = cast(Vec3::ZERO, Vec3::X, 0., probe, &shape).unwrap();
        assert_eq!(t, 0.);
        assert!(normal.is_normalized());
        assert!(cast(Vec3::Y * 2., Vec3::X, 5., probe, &shape).is_none());
    }
}
