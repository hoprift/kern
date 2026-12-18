//! Offline 120 Hz traffic observer. The AI supplies its own pre-contact poses.
//! No player pose or collision response is copied back from the reference.
const DT: f64 = 1. / 120.;
fn smooth(x: f64, lo: f64, hi: f64) -> f64 {
    let t = ((x - lo) / (hi - lo)).clamp(0., 1.);
    t * t * (3. - 2. * t)
}
fn settle(p: &mut [f64]) {
    p[7] *= 0.25;
    p[9] *= 0.25;
    p[10] = 0.;
    p[11] = 0.;
    p[54] = 0.;
    p[55] = 0.;
    p[56] = 0.24;
    p[73] = 0.;
}
/// Bot rows contain distance, lane, speed, lift, last lane, limits, flight,
/// active flag, last distance, then persisted touching, gap, reward timer,
/// contact type, projected distance and lane.
pub fn traffic(p: &mut [f64], rows: &mut [f64], lap: f64) -> bool {
    resolve(p, rows, lap, false)
}

/// In the active race the caller also consumes the opponent velocity.
pub fn race_contacts(p: &mut [f64], rows: &mut [f64], lap: f64) -> bool {
    resolve(p, rows, lap, true)
}

fn resolve(p: &mut [f64], rows: &mut [f64], lap: f64, active: bool) -> bool {
    if p.len() != 80
        || !rows.len().is_multiple_of(16)
        || rows.len() > 16 * 16
        || !lap.is_finite()
        || lap < 10.
        || p.iter()
            .chain(rows.iter())
            .any(|n| !n.is_finite() || n.abs() > 1e8)
        || p[18] <= 0.
        || p[33] >= p[34]
        || rows
            .as_chunks::<16>()
            .0
            .iter()
            .any(|b| b[8] != 0. && b[5] >= b[6])
    {
        return false;
    }
    let relative = |d: f64| (d + lap * 0.5).rem_euclid(lap) - lap * 0.5;
    // road_tick decrements this timer before movement and resets it to
    // exactly 0.24 on a wall contact. That tick cannot receive a draft.
    let mut contact = p[56] == 0.24 || (active && p[45] > 0.);
    if active {
        p[46] = 0.;
        p[47] = 0.;
    }
    for b in rows.as_chunks_mut::<16>().0 {
        b[13] = 0.;
        if b[8] == 0. {
            continue;
        }
        b[12] = (b[12] - DT).max(0.);
        let gap = relative(b[9] - p[0]);
        let sep = relative(b[0] - p[0]);
        let dx = p[1] - b[1];
        b[14] = b[0];
        b[15] = b[1];
        if b[11] > 0.
            && gap <= 0.
            && gap > -3.
            && dx.abs() > 2.35
            && dx.abs() < 3.65
            && p[2] > 26.
            && p[51] == 0.
            && !contact
            && p[41] == 0.
            && b[7] == 0.
            && b[12] == 0.
        {
            if active {
                p[46] = if dx.abs() < 2.78 { 2. } else { 1. };
            }
            if p[15] <= 0.32 {
                p[15] = 0.32;
                p[78] = 0.;
            }
            p[36] = (p[36] + 12.).min(100.);
            b[12] = 6.;
        }
        b[11] = gap;
        let lift = (p[39] - b[3]).abs();
        if sep.abs() > 4.5 || dx.abs() > 2.58 || lift >= 1.35 {
            b[10] = 0.;
        }
        if sep.abs() >= 4.16 || dx.abs() >= 2.33 || lift >= 1.35 {
            continue;
        }
        let fresh = b[10] == 0.;
        b[10] = 1.;
        b[12] = 6.;
        let depth = 4.18 - sep.abs();
        let overlap = 2.35 - dx.abs();
        if depth < overlap && sep.abs() > 2.5 {
            b[13] = 1.;
            b[14] += sep.signum() * depth;
            let sign = if p[12] < 0. { -1. } else { 1. };
            let closing = (sign * p[2] - b[2]) * sep.signum();
            if closing <= 0. {
                continue;
            }
            p[2] = (p[2] - sign * closing * 1.08 * sep.signum() * 0.5).clamp(0., p[2].max(p[18]));
            if active {
                b[2] = (b[2] + closing * 0.54 * sep.signum()).clamp(0., b[2].max(p[37]));
            }
            if closing <= 5. {
                continue;
            }
            p[5] += (dx * closing * 0.024).clamp(-0.8, 0.8);
            if fresh {
                p[51] = p[51].max(0.42);
            }
            settle(p);
        } else {
            b[13] = 2.;
            let side = if dx < 0. { -1. } else { 1. };
            let margin = (p[4].sin().abs() * 1.6).min((p[34] - p[33]) * 0.4);
            let room = (if side > 0. {
                p[34] - margin - p[1]
            } else {
                p[1] - p[33] - margin
            })
            .max(0.);
            let other = (if side > 0. { b[1] - b[5] } else { b[6] - b[1] }).max(0.);
            let clearance = overlap + if fresh { 0.09 } else { 0. };
            let push = room.min((clearance * 0.5).max(clearance - other));
            p[1] += side * push;
            b[15] -= side * other.min(clearance - push);
            let closing = side * ((b[1] - b[4]) / DT - p[3]);
            if closing > 0. {
                p[3] = if fresh && room > push {
                    side * rebound(closing)
                } else {
                    0.
                };
                if fresh {
                    p[5] += (side * sep * closing * 0.028).clamp(-0.65, 0.65);
                    if closing > 5. {
                        settle(p);
                        p[51] = p[51].max(0.18 + 0.14 * smooth(closing, 5., 14.));
                    }
                }
            }
        }
        if active {
            p[47] = 1.;
        }
        contact = true;
        p[15] = 0.;
        p[72] = 1.;
        p[76] = 0.;
        p[77] = 0.;
    }
    p[79] = 0.;
    if !contact && p[51] == 0. && p[41] == 0. && p[2] > 24. && p[12] > 0. {
        for b in rows.as_chunks::<16>().0 {
            let gap = relative(b[14] - p[0]);
            if b[8] > 0. && b[7] == 0. && b[3] <= 0.1 && b[2] >= 18. && gap > 5. && gap < 32. {
                p[79] = p[79].max(
                    (1. - smooth((p[1] - b[15]).abs(), 0.55, 2.1)) * (1. - smooth(gap, 7., 32.)),
                );
            }
        }
        if p[79] > 0.04 && p[15] == 0. && p[38] == 0. {
            p[36] = (p[36] + DT * 11. * p[79]).min(100.);
        }
    }
    true
}
/// Apply one ordered server event between ticks, including persistent contacts.
pub fn party_impact(p: &mut [f64], event: &[f64]) -> bool {
    let &[dx, dv, back, hard, fresh, left, right, lap, boost] = event else {
        return false;
    };
    if p.len() != 80
        || p.iter()
            .chain(event)
            .any(|x| !x.is_finite() || x.abs() > 1e8)
        || left > right
        || lap <= 0.
        || back < 0.
        || p[2] < 0.
        || p[37] <= 0.
        || p[18] <= 0.
        || [hard, fresh, boost].iter().any(|&v| v != 0. && v != 1.)
    {
        return false;
    }
    let sign = if p[12] == -1. { -1. } else { 1. };
    let limit = if sign < 0. {
        12.
    } else if boost > 0. {
        p[37]
    } else {
        p[18].max(p[2])
    };
    p[0] = (p[0] - if p[2] > 0. { sign * back } else { 0. }).max(-lap);
    p[2] = (p[2] + sign * dv).clamp(0., limit);
    let side = dx.signum();
    let closing = -side * p[3];
    if dx != 0. {
        p[1] = (p[1] + dx).clamp(left, right);
        let blocked = if dx > 0. { p[1] >= right } else { p[1] <= left };
        if closing > 0. {
            p[3] = if blocked || fresh == 0. {
                0.
            } else {
                side * rebound(closing)
            };
        }
        if fresh > 0. && !blocked {
            p[3] = side * (side * p[3]).max((dx.abs() * 2.).min(1.6));
        }
    }
    let strong = dx != 0. && fresh > 0. && closing > 5.;
    if strong {
        p[51] = p[51].max(0.18 + 0.14 * smooth(closing, 5., 14.));
    }
    for _ in 0..(usize::from(strong) + usize::from(hard > 0.)) {
        for i in [10, 11, 54, 55, 73] {
            p[i] = 0.;
        }
        p[7] *= 0.25;
        p[9] *= 0.25;
        p[56] = 0.24;
    }
    if hard > 0. && dv > 0. {
        p[5] += ((if dx != 0. { dx } else { p[6] }) * dv * 0.06).clamp(-1., 1.);
    }
    if fresh > 0. {
        p[51] = p[51].max(if hard > 0. { 0.42 } else { 0.15 });
    }
    true
}

// A grazing contact cannot inject a fixed lateral kick into either car.
fn rebound(closing: f64) -> f64 {
    (0.45 * smooth(closing, 0., 3.) + closing * 0.18).min(2.6)
}

#[test]
fn glancing_contacts_have_no_minimum_kick() {
    assert_eq!(rebound(0.), 0.);
    assert!(rebound(0.1) < 0.1);
    assert_eq!(rebound(20.), 2.6);
}
