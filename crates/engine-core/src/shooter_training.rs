//! Training range. The renderer owns the authored stations and the baked poses.

/// 0/1: [dt, time, player x, player z] and packed hologram/disc rows.
/// 2/3: [hp or radius, wait, damage or offset, score, applied, kill or center].
/// A rejected packet never changes the caller's state.
pub fn shooter_training(op: u32, p: &mut [f64]) -> bool {
    if p.iter().any(|v| !v.is_finite() || v.abs() > 1e9) {
        return false;
    }
    match op {
        0 | 1 if p.len() >= 4 && p[0] >= 0. => {
            let (dt, time, px, pz) = (p[0], p[1], p[2], p[3]);
            let stride = if op == 0 { 6 } else { 8 };
            let rows = &mut p[4..];
            if !rows.len().is_multiple_of(stride)
                || rows.chunks_exact(stride).any(|r| {
                    if op == 0 {
                        !(0.0..=100.0).contains(&r[2]) || r[3] < 0.
                    } else {
                        r[4] < 0.
                    }
                })
            {
                return false;
            }
            for (i, r) in rows.chunks_exact_mut(stride).enumerate() {
                if op == 0 {
                    // x, z, health, cooldown, facing, respawn event
                    let waiting = r[3] > 0.;
                    r[3] = (r[3] - dt).max(0.);
                    r[4] = (r[0] - px).atan2(r[1] - pz);
                    r[5] = f64::from(waiting && r[3] == 0.);
                    if r[5] != 0. {
                        r[2] = 100.;
                    }
                } else {
                    // base x, base y, z, travel, cooldown, x, y, facing
                    r[4] = (r[4] - dt).max(0.);
                    r[5] = r[0] + r[3] * (time * 0.83 + i as f64 * 1.7).sin();
                    r[6] = r[1] + 0.12 * (time * 1.6 + i as f64).sin();
                    r[7] = (px - r[5]).atan2(pz - r[2]);
                }
            }
            true
        }
        2 | 3 if p.len() == 6 && p[0] > 0. && p[1] == 0. && p[3] >= 0. && p[3].fract() == 0. => {
            if op == 2 {
                if p[0] > 100. || p[2] <= 0. {
                    return false;
                }
                p[4] = p[2].min(p[0]);
                p[0] -= p[4];
                p[5] = f64::from(p[0] == 0.);
                if p[0] == 0. {
                    p[1] = 2.4;
                    p[3] += 1.;
                }
            } else {
                if !(0.0..=p[0]).contains(&p[2]) {
                    return false;
                }
                p[1] = 1.3;
                p[3] += 1.;
                p[4] = 1.;
                p[5] = f64::from(p[2] < p[0] * 0.19);
            }
            true
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_score_per_elimination() {
        let mut hit = [100., 0., 60., 7., 0., 0.];
        assert!(shooter_training(2, &mut hit));
        assert_eq!(hit, [40., 0., 60., 7., 60., 0.]);
        assert!(shooter_training(2, &mut hit));
        assert_eq!(hit, [0., 2.4, 60., 8., 40., 1.]);
        assert!(!shooter_training(2, &mut hit));
    }

    #[test]
    fn respawn_event_is_transient() {
        let mut actors = [2.4, 0., 0., 0., 1., 1., 0., 2.4, 0., 0.];
        assert!(shooter_training(0, &mut actors));
        assert_eq!(actors[6], 100.);
        assert_eq!(actors[9], 1.);
        assert!(shooter_training(0, &mut actors));
        assert_eq!(actors[9], 0.);
    }

    #[test]
    fn rejects_partial_rows_and_bad_values() {
        let mut data = [1.; 15];
        assert!(!shooter_training(0, &mut data));
        assert_eq!(data, [1.; 15]);
        data[4] = f64::NAN;
        assert!(!shooter_training(1, &mut data[..12]));
    }
}
