use super::DT;
pub fn launch(p: &mut [f64]) -> bool {
    if p.len() != 4 {
        return false;
    }
    p[3] = f64::from(p[0] == 0. && (-0.18..=0.42).contains(&p[1]));
    if p[3] > 0. {
        p[0] = 1.;
        p[2] = p[2].max(0.68)
    }
    true
}
fn stunt(c: &mut [f64], code: f64, value: f64) {
    c[1] = if c[0] < c[2] { (c[1] + 1.).min(5.) } else { 1. };
    c[2] = c[0] + 4.;
    c[3] += value * c[1];
    c[4] = code;
    c[5] = value * c[1];
}
/// Shared prefix: time, flow, expiration, points, last stunt, award.
pub fn skills(c: &mut [f64]) -> bool {
    if c.len() != 40 {
        return false;
    }
    let pass = c[6] > 0.;
    if !pass || c[0] > c[8] {
        c[7] = 0.
    }
    c[4] = 0.;
    c[31..36].fill(0.);
    if c[9] > 0. || c[10] > 0. {
        c[7] = 0.;
        c[11] = 1.;
        c[12..17].fill(0.);
        return true;
    }
    let (slide, air, v, yaw, lat, gas, curve) =
        (c[17].abs(), c[18] > 0., c[19], c[20], c[21], c[22], c[23]);
    let angle = (yaw - lat.atan2(v.max(12.))).abs();
    c[36] = angle.to_degrees().round();
    if !air && slide > 0.24 && (22.0..=39.).contains(&c[36]) && gas > 0. {
        c[16] += DT
    }
    if slide > 0.24 && !air && v > 12. {
        c[14] += DT * v * slide * (2. + 6. * angle)
    } else if slide < 0.15 && c[14] > 0. && !(c[24] > 0. && c[25] != 0.) {
        let level = [36., 90., 160.].into_iter().filter(|&v| c[14] >= v).count();
        if level > 0 && v > 10. && !air {
            let perfect = c[16] > 0.46 && level > 1;
            c[30] = f64::from(perfect);
            let turbo = if perfect {
                1.12
            } else {
                [0., 0.32, 0.55, 0.8][level]
            };
            if turbo >= c[15] {
                c[15] = turbo;
                c[31] = if perfect { 4. } else { level as f64 }
            }
            c[12] = if c[13] > 0. { (c[12] + 1.).min(5.) } else { 1. };
            c[13] = if pass { 8. } else { 3.1 };
            if pass {
                c[7] += 1.;
                c[8] = c[0] + 8.;
                if c[7] >= 2. {
                    if c[15] <= 1.45 {
                        c[15] = 1.45;
                        c[31] = 5.
                    }
                    c[7] = 0.;
                    c[3] += 500.
                }
            }
            c[32] = (c[14] * c[12]).round();
            c[3] += c[32];
            if perfect && c[29] > 0. {
                stunt(c, 6., 150.)
            }
            c[33] = (6. + c[32] / 22.).round().min(32.);
            c[28] = (c[28] + c[33]).min(100.);
        }
        c[14] = 0.;
        c[16] = 0.;
    }
    if slide < 0.24 {
        c[13] = (c[13] - DT).max(0.)
    }
    if c[13] == 0. {
        c[12] = 0.
    }
    if curve.abs() > 0.008 && v > 20. && !air {
        c[26] += DT * v;
        if (c[37] + curve.signum() * 4.2).abs() < 1.55 {
            c[27] += DT * v
        }
    } else if curve.abs() < 0.005 || air {
        if c[26] > 35. && c[11] == 0. {
            let ideal = c[27] > c[26] * 0.36;
            if ideal && gas > 0.65 && slide < 0.18 && c[15] <= 0.34 {
                c[15] = 0.34;
                c[31] = 6.
            }
            c[34] = if ideal { 14. } else { 7. };
            c[28] = (c[28] + c[34]).min(100.)
        }
        c[26] = 0.;
        c[27] = 0.;
        c[11] = 0.
    }
    true
}
/// Compute stunt streaks, counter attacks, running order and interpolated final rank.
pub fn field(p: &mut [f64]) -> bool {
    if p.len() < 32 {
        return false;
    }
    let (c, bots) = p.split_at_mut(32);
    let (rows, tail) = bots.as_chunks_mut::<12>();
    if !tail.is_empty() {
        return false;
    }
    c[4] = 0.;
    let (d, x, v, goal) = (c[6], c[7], c[8], c[9]);
    let clean = c[10] == 0. && c[11] > 0. && d >= c[12] && v > 25.;
    if c[10] > 0. {
        c[2] = 0.;
        c[22] = 0.
    }
    let open = c[13] > 0.;
    let air = c[14] > 0.;
    let clearance = (x - c[15]).min(c[16] - x) - 1.6 * c[17].sin().abs();
    c[18] = if clean && open && !air && clearance > 0. && clearance < 0.48 {
        c[18] + DT
    } else {
        0.
    };
    if c[18] > 0.26 && d > c[19] {
        stunt(c, 1., 80.);
        c[19] = d + 160.
    }
    let (mut left, mut right) = (false, false);
    c[26] = 1.;
    for (i, b) in rows.iter_mut().enumerate() {
        let id = (i + 1) as f64;
        b[10] = 0.;
        if b[6] > 0. {
            continue;
        }
        if if d >= goal {
            b[5] > 0. && b[5] < c[25]
        } else {
            b[5] > 0. || b[0] > d
        } {
            c[26] += 1.
        }
        if b[5] > 0. {
            b[8] = 0.;
            continue;
        }
        let gap = b[0] - d;
        let dx = b[1] - x;
        let crossed = b[8] > 0. && gap <= 0. && gap > -3. && b[8] < 3.;
        b[8] = gap;
        if !clean || b[7] > 0. {
            continue;
        }
        if open && !air && b[3] == 0. && gap.abs() < 3. && dx.abs() > 2.33 && dx.abs() < 3.7 {
            left |= dx < 0.;
            right |= dx > 0.;
        }
        if !crossed || c[0] < b[9] || b[2] < 0. || v <= b[2] {
            continue;
        }
        b[9] = c[0] + 6.;
        if air && c[21] > 1.3 + b[4] {
            stunt(c, 2., 240.)
        }
        if c[22] != 0. && c[22] != id && c[0] - c[23] < 2.5 {
            stunt(c, 3., 180.)
        }
        c[22] = id;
        c[23] = c[0];
        if goal - d < 25. {
            c[24] = id
        }
        b[10] = c[0] + 3.2;
        b[11] = c[0] + 1.;
    }
    if left && right && v > 38. && d > c[20] {
        stunt(c, 4., 200.);
        c[20] = d + 100.
    }
    if clean
        && d >= goal
        && c[24] >= 1.
        && let Some(b) = rows.get(c[24] as usize - 1)
        && b[6] == 0.
        && b[5] == 0.
        && goal - b[0] < 12.
    {
        stunt(c, 5., 350.);
        c[24] = 0.
    }
    true
}
/// Quantize a sample or interpolate a bracket, keeping the existing storage format.
pub fn ghost(p: &mut [f64]) -> bool {
    if p.len() != 24 {
        return false;
    }
    let scale = [
        1000., 100., 100., 1000., 100., 1000., 1000., 1000., 1000., 100.,
    ];
    match p[0] {
        0. | 1. | 2. => {
            let ms = p[4] * 1000.;
            p[1] = if p[0] == 1. && ms - p[2] < 65. {
                0.
            } else if p[0] == 2. && p[2] >= ms.round() {
                2.
            } else {
                1.
            };
            for (i, k) in scale.into_iter().enumerate() {
                p[i + 4] = (p[i + 4] * k + 0.5).floor()
            }
        }
        3. => {
            if p[14] <= p[4] {
                return false;
            }
            let u = ((p[1] * 1000. - p[4]) / (p[14] - p[4])).clamp(0., 1.);
            for (i, k) in scale.into_iter().enumerate() {
                p[i + 4] = (p[i + 4] + (p[i + 14] - p[i + 4]) * u) / k
            }
        }
        4. => p[1] = f64::from(p[2] > 0. && (p[3] <= 0. || p[2] < p[3])),
        _ => return false,
    }
    true
}
