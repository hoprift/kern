use super::{DT, crossing, damp};
pub(super) fn train(t: f64) -> bool {
    let front = (t * 18. + 78.) % 270. - 81.;
    front > -11. && front < 72.
}
pub(super) fn crane(i: usize, t: f64) -> (f64, f64) {
    let wave = (t * 1.14 + i as f64 * 2.35).sin();
    let u = ((wave.abs() - 0.27) / 0.36).clamp(0., 1.);
    (
        5.25 * (wave * 2.).clamp(-1., 1.),
        1.55 + 6. * (1. - u * u * (3. - 2. * u)),
    )
}
pub(super) fn cars(t: f64) -> impl Iterator<Item = (f64, f64)> {
    (0..15).filter_map(move |i| {
        let u = (f64::from(i * 39) + t * 20.) % 585.;
        (u > 10. && u < 573.).then_some((1900. + u, [-6., 0., 6.][((i * 7 + i / 3) % 3) as usize]))
    })
}
pub(super) const CRANES: [f64; 3] = [1507., 1586., 1656.];
pub(super) const GATES: [(f64, f64); 3] = [(1518., 5.), (1627., 13.), (1742., 6.)];
fn hazard(zone: i32, a: f64, b: f64, x: f64, t: f64, upper: bool) -> f64 {
    if b <= a {
        return 0.;
    }
    match zone {
        2 if a < 1270. && b >= 1265.5 && !upper && train(t) => 1.,
        4 if CRANES.iter().enumerate().any(|(i, &d)| {
            let (cx, y) = crane(i, t);
            a < d && b >= d && y < 3. && (cx - x).abs() < 4.25
        }) =>
        {
            2.
        }
        5 if b > 1900.
            && a < 2485.
            && cars(t).any(|(d, lane)| a < d + 3.8 && b > d - 3.8 && (x - lane).abs() < 2.13) =>
        {
            3.
        }
        _ => 0.,
    }
}
/// Each row describes one sampled route (factory, pirate, upper, cut, dry, time).
pub fn pace(p: &mut [f64]) -> bool {
    let (rows, tail) = p.as_chunks_mut::<6>();
    if !tail.is_empty() {
        return false;
    }
    for r in rows {
        let [factory, pirate, upper, secret, dry, t] = *r;
        r[0] = if factory > 0. && (upper > 0. || secret > 0.) {
            if upper > 0. { 1.24 } else { 1.31 }
        } else if pirate > 0. && secret > 0. {
            if (t * std::f64::consts::PI / 9.).cos() < 0. {
                0.88
            } else {
                1.24
            }
        } else if upper > 0. {
            1.09
        } else if secret > 0. {
            1.18
        } else if dry > 0. {
            1.16
        } else {
            1.
        };
    }
    true
}
fn reward(r: &mut [f64], code: f64, value: f64) {
    r[30] = (r[30] + value).min(100.);
    r[48] = code;
    r[49] = value;
}
fn burst(r: &mut [f64], code: f64, time: f64) {
    if r[29] <= time {
        r[29] = time;
        r[50] = code;
    }
}
fn flight(r: &mut [f64], a: f64, b: f64) {
    let speed = r[3];
    let was = r[21] > 0.;
    let crest = r[22] > 0.;
    r[24] = (r[24] - DT).max(0.);
    if !was && speed > 52. && a < r[16] && b >= r[16] {
        r[21] = 1.;
        r[22] = 1.;
        r[20] = (speed - 52.) * 0.14
    }
    if r[6] == 10. && r[21] == 0. && r[47] > 3. && speed > 32. && a < 2290. && b >= 2290. {
        r[21] = 1.;
        r[23] = 1.;
        r[20] = 11.4;
        r[18] = 0.1
    }
    if b > a && r[14] > 0.7 && r[15] == 0. && r[21] == 0. {
        r[21] = 1.;
        r[18] = 1.6;
        r[20] = speed * 0.16
    }
    if r[21] > 0. {
        r[20] -= DT
            * if r[23] > 0. {
                7.2
            } else if r[6] == 10. && r[1].rem_euclid(r[4]) > 1500. {
                20.
            } else {
                r[17]
            };
        r[18] += r[20] * DT;
        r[19] = r[20].atan2(speed.max(34.)) * 0.65;
        if r[18] <= 0. {
            r[18] = 0.;
            r[19] = 0.;
            r[21..24].fill(0.);
            r[24] = 0.23
        }
    } else {
        r[18] = 1.6 * r[15].powi(2);
        r[19] = 0.16 * r[15]
    }
    if r[7] != 0. {
        return;
    }
    if r[21] > 0. && r[22] == 0. {
        r[40] = damp(r[40], (r[37] - r[36]) * 0.17, 4.);
        r[41] = damp(r[41], r[38] * 0.36, 4.);
        r[19] += r[40]
    } else if was && !crest {
        if r[41].abs() < 0.11 && r[40].abs() < 0.09 && r[39].abs() < 6. && r[25] == 0. {
            reward(r, 10., 16.);
            r[54] = 1.;
            r[3] = speed.max((speed + 6.).min(r[13]));
            burst(r, 4., 0.46)
        } else {
            r[44] = (r[40].abs() * 4. + r[41].abs() * 2. + r[39].abs() * 0.03).min(1.);
            if r[41].abs() > 0.24 {
                r[3] *= 0.92;
                r[26] = 0.22
            }
        }
        r[42] += r[40] * 0.52;
        r[43] += r[41] * 0.32;
        r[40] = 0.;
        r[41] = 0.;
    }
}
// Header: counts and immutable deck gates, pads and obstacles. One 64-value row per driver.
pub fn step(p: &mut [f64]) -> bool {
    if p.len() < 3
        || p[..3]
            .iter()
            .any(|v| *v < 0. || *v > 1024. || v.fract() != 0.)
    {
        return false;
    }
    let (g, n, o) = (p[0] as usize * 2, p[1] as usize * 3, p[2] as usize * 5);
    if p.len() < 3 + g + n + o + 64 {
        return false;
    }
    let (scene, rows) = p[3..].split_at_mut(g + n + o);
    let (gates, tail) = scene.split_at(g);
    let (pads, objects) = tail.split_at(n);
    let (rows, rest) = rows.as_chunks_mut::<64>();
    if !rest.is_empty() {
        return false;
    }
    for r in rows {
        if r[7] == 3. {
            continue;
        }
        let (old, x, lap, t, zone) = (r[0], r[2], r[4], r[5], r[6] as i32);
        if lap <= 0. || r[17] <= 0. {
            return false;
        }
        let a = old.rem_euclid(lap);
        let player = r[7] == 0.;
        r[48..58].fill(0.);
        if r[7] != 2. {
            let air = r[21] > 0.;
            let upper = r[8] > 0.;
            let impact = if air {
                0.
            } else {
                hazard(zone, a, a + r[1] - old, x, t, r[58] > 0.)
            };
            if impact == 1. {
                r[1] = old + (1265.5 - a).max(0.);
                r[3] = 0.
            }
            let end = r[1];
            let b = a + end - old;
            let best = r[12];
            let fresh = !player || end > best;
            let passed = |m: f64| a < m && b >= m && (!player || best < old - a + m);
            r[12] = best.max(end);
            if upper {
                for &[mark, lane] in gates.as_chunks::<2>().0 {
                    if passed(mark) {
                        if (x - lane).abs() > 2.1 {
                            r[3] *= 0.74;
                            r[26] = 0.32;
                            r[48] = 1.
                        } else if player {
                            reward(r, 2., 6.)
                        }
                    }
                }
            }
            if player && r[9] > 0. && passed(r[11] + 5.) {
                r[51] = 1.;
                reward(r, 3., 12.)
            }
            let bypass = r[10] > 0. && (183.0..258.).contains(&a) && r[47] > 9.5;
            if !bypass {
                r[28] = 0.
            }
            if r[10] > 0.
                && a < 221.
                && b >= 221.
                && (x - 14.85 - 3.1 * (t * 2.15).sin()).abs() < 2.2
            {
                r[3] *= 0.68;
                r[26] = 0.32;
                r[28] = 1.
            } else if bypass && r[28] == 0. && passed(254.) {
                r[51] = 2.;
                reward(r, 4., 15.);
                burst(r, 1., 0.55)
            }
            r[34] = (r[34] - DT).max(0.);
            if !air && fresh {
                for &[mark, lane, e] in pads.as_chunks::<3>().0 {
                    if a < mark && b >= mark && (x - lane).abs() <= 1.55 {
                        r[34] = 0.85;
                        r[35] = e;
                        r[52] = e;
                        r[3] = if e > 0. {
                            r[3].max((r[3] + 8.).min(r[13]))
                        } else {
                            r[3] * 0.71
                        };
                        break;
                    }
                }
            }
            if impact > 0. && t >= r[27] {
                r[27] = t + 0.85;
                r[3] *= 0.61;
                r[26] = 0.42;
                r[25] = 1.;
                r[48] = 11. + impact
            }
            if zone == 9 {
                for (i, (mark, lane)) in GATES.into_iter().enumerate() {
                    if !passed(mark) {
                        continue;
                    }
                    if i == 0 {
                        r[32] = 0.
                    }
                    if (x - lane).abs() <= 4.5 {
                        r[32] += 1.;
                        reward(r, 5., 9.);
                        if player && r[32] == 3. {
                            burst(r, 2., 1.7)
                        }
                    } else {
                        r[3] *= 0.84;
                        r[48] = 6.
                    }
                }
            }
            if !air {
                let nose = (old + 2.).rem_euclid(lap);
                for (i, &[mark, lane, width, travel, vent]) in
                    objects.as_chunks::<5>().0.iter().enumerate()
                {
                    let Some(fraction) = obstacle_fraction(nose, end - old, mark, lap) else {
                        continue;
                    };
                    let at = t - (1. - fraction) * DT;
                    if vent > 0. && (at * 1.84 + mark).sin() <= 0. {
                        continue;
                    }
                    let center = if vent > 0. {
                        0.
                    } else {
                        lane + travel * (at * 1.22 + mark).sin()
                    };
                    let crossing_x = r[47] + (x - r[47]) * fraction;
                    let clearance = (crossing_x - center).abs() - width - 1.;
                    if clearance < 0. {
                        r[3] *= 0.72;
                        r[26] = 0.3;
                        r[25] = 1.;
                        r[48] = 7.;
                        r[55] = (i + 1) as f64
                    } else if fresh && clearance < 0.85 && r[3] > 30. {
                        reward(r, 8., 9.)
                    }
                    break;
                }
            }
            if player && fresh && r[59] > 0. {
                for i in 0..3 {
                    let mark = r[59] + (r[60] - r[59]) * (0.17 + 0.33 * f64::from(i));
                    let lane = f64::from(1 - i)
                        * if r[45] % 2. == 1. { -1. } else { 1. }
                        * if zone % 2 == 1 { 3.5 } else { -3.5 };
                    if a < mark && b >= mark && (x - lane).abs() < 1.9 {
                        r[31] += 1.;
                        r[53] = r[31];
                        let triple = r[31] == 3.;
                        reward(r, 9., if triple { 18. } else { 6. });
                        if triple {
                            let jackpot = r[46] > 0.;
                            if jackpot {
                                r[33] += 777.;
                                r[48] = 11.
                            }
                            burst(r, 3., if jackpot { 2.1 } else { 1.45 })
                        }
                    }
                }
            }
        }
        let b = a + r[1] - old;
        flight(r, a, b);
        let goal = r[61];
        if goal > 0. && r[1] >= goal {
            r[56] = crossing(t, r[1], goal, old)
        }
        if (r[1] / lap).floor() > (old / lap).floor() {
            r[57] = if r[62] > 0. { 2.8 } else { 1.75 }
        }
    }
    true
}

// Front bumper crosses a thin obstacle plane once, including at the lap seam.
fn obstacle_fraction(nose: f64, travel: f64, mark: f64, lap: f64) -> Option<f64> {
    let distance = (mark - nose).rem_euclid(lap);
    if distance > 0. && distance <= travel {
        Some(distance / travel)
    } else {
        None
    }
}

#[test]
fn crossing_is_continuous_across_lap_boundary() {
    assert_eq!(obstacle_fraction(99.75, 1., 0.25, 100.), Some(0.5));
    assert_eq!(obstacle_fraction(4., 1., 4., 100.), None);
    assert_eq!(obstacle_fraction(4., 1., 5., 100.), Some(1.));
    assert_eq!(obstacle_fraction(4., -1., 5., 100.), None);
}
