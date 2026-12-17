use super::{DT, step};
fn sample(old: f64, end: f64) -> [f64; 67] {
    let mut p = [0.; 67];
    let r = &mut p[3..];
    r[0] = old;
    r[1] = end;
    r[3] = 60.;
    r[4] = 4000.;
    r[5] = 1.;
    r[13] = 66.;
    r[16] = 4001.;
    r[17] = 21.;
    r[61] = 4000.;
    p
}
#[test]
fn ramp_crest_orbit_and_landing() {
    let mut p = sample(100., 100.5);
    p[3 + 14] = 0.98;
    assert!(step(1, &mut p));
    assert!(p[3 + 18] > 1.6);
    let mut p = sample(99.9, 100.1);
    p[3 + 16] = 100.;
    assert!(step(1, &mut p));
    assert_eq!(p[3 + 22], 1.);
    let mut p = sample(2289.9, 2290.1);
    p[3 + 6] = 10.;
    p[3 + 47] = 4.;
    assert!(step(1, &mut p));
    assert_eq!(p[3 + 23], 1.);
    let mut p = sample(101., 101.5);
    p[3 + 21] = 1.;
    p[3 + 20] = -4.;
    assert!(step(1, &mut p));
    assert_eq!(p[3 + 54], 1.);
    assert_eq!(p[3 + 30], 16.);
}
#[test]
fn train_and_bridge_are_separate() {
    for upper in [0., 1.] {
        let mut p = sample(1265.4, 1265.8);
        p[3 + 6] = 2.;
        p[3 + 58] = upper;
        assert!(step(1, &mut p));
        assert_eq!(p[4], if upper == 0. { 1265.5 } else { 1265.8 })
    }
}
#[test]
fn shortcut_and_finish_are_counted_once() {
    let mut p = sample(103., 106.);
    p[3 + 9] = 1.;
    p[3 + 11] = 100.;
    assert!(step(1, &mut p));
    assert!(step(1, &mut p));
    assert_eq!(p[3 + 30], 12.);
    let mut p = sample(3999.75, 4000.25);
    assert!(step(1, &mut p));
    assert_eq!(p[3 + 56], 1. - DT / 2.);
}
#[test]
fn contact_wraps_at_finish() {
    let mut p = [0.; 24];
    p[..12].copy_from_slice(&[998., 1., 45., 0., 0., 1., 1000., 0., 3., 0., 0., 0.]);
    p[12..].copy_from_slice(&[2., 1., 15., 0., 0., 1., 1000., 0., 1., 0., 0., 0.]);
    assert!(step(3, &mut p));
    assert_eq!((p[0], p[2], p[10]), (998., 15., 1.));
}
#[test]
fn shots_respect_median_and_do_not_repeat() {
    for kind in [0., 1., 2.] {
        let mut p = [0.; 31];
        p[0] = 1.;
        p[1] = 1000.;
        p[3] = 0.1;
        p[4] = 50.;
        p[10] = -1.;
        p[18..].copy_from_slice(&[kind, 0., -0.1, 1., 2., 0.5, 0., -8., 8., 1., 1., 0., 0.]);
        assert!(step(5, &mut p));
        assert_eq!(p[4], 50.);
        p[27] = 0.;
        assert!(step(5, &mut p));
        let speed = p[4];
        assert!(speed < 50.);
        assert!(step(5, &mut p));
        assert_eq!(speed, p[4]);
    }
}
#[test]
fn pickups_and_cooldowns_repeat_with_the_same_seed() {
    let mut a = [0.; 29];
    a[..10].copy_from_slice(&[0., 1000., 42., 1., 0., 30., 30., 30., 5., 5.]);
    a[15] = -1.;
    a[18] = -1.;
    let mut b = a;
    assert!(step(4, &mut a));
    assert!(step(4, &mut b));
    assert_eq!(a, b);
    assert!(a[15] >= 0.);
    a[15] = -1.;
    assert!(step(4, &mut a));
    assert_eq!(a[15], -1.);
}
#[test]
fn rank_uses_interpolated_finish_and_ghost_rounds_like_js() {
    let mut p = [0.; 44];
    p[6] = 100.;
    p[9] = 100.;
    p[25] = 5.;
    p[37] = 5.001;
    assert!(step(7, &mut p));
    assert_eq!(p[26], 1.);
    p[37] = 4.999;
    assert!(step(7, &mut p));
    assert_eq!(p[26], 2.);
    let mut g = [0.; 24];
    g[6] = -0.125;
    assert!(step(8, &mut g));
    assert_eq!(g[6], -12.);
}
#[test]
fn powered_exit_and_braking_limits() {
    let mut p = [3., 100., 1., -5., 5., 1., DT, 2., 0., 40., 0., 0.];
    assert!(step(12, &mut p));
    assert_eq!(p[1], 40.);
    assert_eq!(p[5], 0.);
    let mut plan = [20., 20., 75., 100., 0., 0.1, 0., 0.];
    assert!(step(9, &mut plan));
    assert!(plan[4] < 75. && plan[4] > plan[5]);
}
#[test]
fn reject_invalid_packets() {
    for stage in 1..=13 {
        assert!(!step(stage, &mut [f64::NAN]));
        assert!(!step(stage, &mut [0.]));
    }
    assert!(!step(1, &mut [1e10; 67]));
}
