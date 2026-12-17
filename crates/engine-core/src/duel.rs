//! Offline two-player weapon and damage comparison at 120 Hz.
//! Both players share the same two weapon definitions read from the arena.
const DT: f64 = 1. / 120.;
/// Two nine-field player records, two weapon records, two commands, range,
/// then outgoing damage for both players. A knockout freezes the round.
pub fn duel_tick(p: &mut [f64]) -> bool {
    if p.len() != 41
        || p.iter().any(|n| !n.is_finite() || *n < 0. || *n > 1e6)
        || p[36..38].iter().any(|v| v.fract() != 0. || *v > 6.)
        || p[18..36].as_chunks::<9>().0.iter().any(|s| {
            s[0] < 1.
                || s[0].fract() != 0.
                || s[1] <= 0.
                || s[2] <= 0.
                || s[3] <= 0.
                || s[7] <= s[6]
                || s[8] > 1.
        })
        || p[..18].as_chunks::<9>().0.iter().any(|a| {
            a[0] > 100.
                || a[1] > 100.
                || !matches!(a[3], 0. | 1.)
                || a[4] > p[18]
                || a[5] > p[27]
                || a[6] > 1.
                || a[7] > 1.
                || a[4].fract() != 0.
                || a[5].fract() != 0.
        })
    {
        return false;
    }
    p[39..].fill(0.);
    if p[0] == 0. || p[9] == 0. {
        return true;
    }
    for seat in 0..2 {
        let i = seat * 9;
        let other = 9 - i;
        let action = p[36 + seat] as u8;
        if matches!(action, 1 | 2) && p[i + 3] != f64::from(action - 1) {
            p[i + 3] = f64::from(action - 1);
            p[i + 6] = 0.;
            p[i + 7] = 0.;
        }
        let slot = p[i + 3] as usize;
        let ammo = i + 4 + slot;
        let w = 18 + slot * 9;
        p[i + 8] = (p[i + 8] - DT).max(0.);
        p[i + 6] = (p[i + 6] + DT / p[w + 1]).min(1.);
        if p[i + 7] > 0. {
            p[i + 7] += DT / p[w + 2];
            if p[i + 7] >= 1. - 1e-9 {
                p[ammo] = p[w];
                p[i + 7] = 0.;
            }
        }
        if p[i + 6] < 1. || p[i + 7] > 0. {
            continue;
        }
        if action == 3 || (action >= 4 && p[ammo] == 0.) {
            if p[ammo] < p[w] {
                p[i + 7] = f64::EPSILON;
            }
            continue;
        }
        if action < 4 || p[i + 8] > 1e-9 {
            continue;
        }
        p[ammo] -= 1.;
        p[i + 8] = p[w + 3];
        if action == 4 {
            continue;
        }
        let falloff = ((p[38] - p[w + 6]) / (p[w + 7] - p[w + 6])).clamp(0., 1.);
        let points =
            (p[w + 4 + usize::from(action == 6)] * (1. - falloff * (1. - p[w + 8]))).round();
        let shield = p[other + 1].min(points);
        let health = p[other].min(points - shield);
        p[other + 1] -= shield;
        p[other] -= health;
        p[39 + seat] = shield + health;
        if p[other] == 0. {
            p[i + 2] += 1.;
            break;
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shield_then_health_and_no_duplicate_kill() {
        let mut p = [0.; 41];
        p[0] = 100.;
        p[1] = 100.;
        p[4] = 2.;
        p[6] = 1.;
        p[9] = 20.;
        p[10] = 10.;
        for i in [18, 27] {
            p[i..i + 9].copy_from_slice(&[2., 0.3, 1., 0.1, 35., 60., 10., 30., 0.5]);
        }
        p[36] = 5.;
        assert!(duel_tick(&mut p));
        assert_eq!((p[9], p[10], p[39], p[2]), (0., 0., 30., 1.));
        assert!(duel_tick(&mut p));
        assert_eq!((p[39], p[2]), (0., 1.));
    }

    #[test]
    fn invalid_slot_is_atomic() {
        let mut p = [1.; 41];
        p[25] = 2.;
        p[34] = 2.;
        p[3] = 2.;
        let before = p;
        assert!(!duel_tick(&mut p));
        assert_eq!(p, before);
    }
}
