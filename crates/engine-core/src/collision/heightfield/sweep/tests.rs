use super::*;
use glam::Vec2;

#[test]
fn slope_reports_surface_point_and_travel() {
    let f = Heightfield::new(2, 2, 8., Vec2::ZERO, vec![0., 8., 0., 8.], None).unwrap();
    let p = Vec3::new(3., 9., 4.);
    let (t, q, n) = f.cast_sphere(p, Vec3::NEG_Y, 9., 1.).unwrap();
    assert!((t - (6. - 2_f32.sqrt())).abs() < 1e-5);
    assert!((q.x - q.y).abs() < 1e-5);
    assert!(n.distance(Vec3::new(-1., 1., 0.).normalize()) < 1e-5);
    assert!(q.distance(p - Vec3::Y * t - n) < 1e-5);
    assert!(f.cast_sphere(p, Vec3::NEG_Y, t - 0.01, 1.).is_none());
    assert_eq!(f.cast_sphere(p.with_y(2.), Vec3::Y, 0., 0.1).unwrap().0, 0.);
}

#[test]
fn holes_keep_rims_and_tangencies() {
    let f = Heightfield::new(
        4,
        4,
        2.,
        Vec2::ZERO,
        vec![0.; 16],
        Some(vec![0, 0, 0, 0, 1, 0, 0, 0, 0]),
    )
    .unwrap();
    let p = Vec3::new(3., 4., 3.);
    assert!(f.cast_sphere(p, Vec3::NEG_Y, 8., 0.99).is_none());
    let (t, _, _) = f.cast_sphere(p, Vec3::NEG_Y, 8., 1.).unwrap();
    assert!((t - 4.).abs() < 1e-5);
    let (t, q, n) = f.cast_sphere(p.with_x(2.3), Vec3::NEG_Y, 8., 0.5).unwrap();
    assert!((t - 3.6).abs() < 1e-5);
    assert!(q.distance(Vec3::new(2., 0., 3.)) < 1e-5);
    assert!(n.distance(Vec3::new(0.6, 0.8, 0.)) < 1e-5);
    assert!(
        f.cast_sphere(p.with_x(2.3).with_y(0.1), Vec3::X, 0., 0.5)
            .is_some()
    );
}

#[test]
fn crest_vertex_and_long_diagonal() {
    let mut heights = vec![0.; 65 * 65];
    heights[32 * 65 + 32] = 3.;
    let f = Heightfield::new(65, 65, 1., Vec2::splat(-32.), heights, None).unwrap();
    let (t, q, n) = f.cast_sphere(Vec3::Y * 8., Vec3::NEG_Y, 10., 0.75).unwrap();
    assert!((t - 4.25).abs() < 1e-5 && q == Vec3::Y * 3. && n == Vec3::Y);
    let p = Vec3::new(-40., 3.4, -40.);
    let d = Vec3::new(1., 0., 1.).normalize();
    let (t, q, _) = f.cast_sphere(p, d, 110., 0.5).unwrap();
    assert!((t - (40. * 2_f32.sqrt() - 0.3)).abs() < 1e-4);
    assert!(q.distance(Vec3::Y * 3.) < 1e-4);
    let reverse = f.cast_sphere(-p.with_y(-3.4), -d, 110., 0.5).unwrap();
    assert!((reverse.0 - t).abs() < 1e-4);
}
