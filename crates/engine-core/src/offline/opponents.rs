use super::{
    DT,
    course::{CRANES, GATES, cars, crane, train},
};
/// Rotate the five driving styles by a seed supplied at reset.
pub fn start(p: &mut [f64]) -> bool {
    if p.len() != 6 {
        return false;
    }
    let offset = (p[0] as u32) % 5;
    for (i, s) in p[1..].iter_mut().enumerate() {
        *s = f64::from((offset + i as u32) % 5)
    }
    true
}
pub fn profile(p: &mut [f64]) -> bool {
    if p.len() < 5 {
        return false;
    }
    let (head, bends) = p.split_at_mut(4);
    let (grip, brake, top, length) = (head[0], head[1], head[2], head[3]);
    if grip <= 0. || brake <= 0. || length <= 0. || top <= 0. {
        return false;
    }
    let n = bends.len();
    for b in bends.iter_mut() {
        *b = top.min((grip / b.abs().max(0.0001)).sqrt())
    }
    for i in (0..2 * n).rev() {
        bends[i % n] =
            bends[i % n].min((bends[(i + 1) % n].powi(2) + 2. * brake * length / n as f64).sqrt())
    }
    true
}
/// Route constraints are applied before the shared speed and overtaking solver.
pub fn routes(p: &mut [f64]) -> bool {
    let (rows, tail) = p.as_chunks_mut::<24>();
    if !tail.is_empty() {
        return false;
    }
    for r in rows {
        let [
            a,
            x,
            v,
            t,
            zone,
            style,
            fork,
            span,
            side,
            cut,
            gate,
            express,
            split,
            commit,
            slot,
            gap,
            until,
            px,
            ..,
        ] = *r;
        let counter = gap < 0. && gap > -36. && t < until;
        let risk = style == 2.;
        let eta = |d: f64| t + (d - a) / v.max(20.);
        let mut lane = None;
        if a >= fork - 108. && a < fork + span {
            let upper = if a >= fork {
                x * side > 0.
            } else {
                risk || style == 1. || counter && px * side < 0.
            };
            lane = Some(if upper { gate } else { -3.3 * side })
        }
        if a >= cut - 88. && a < cut + 160. {
            lane = Some(
                if risk || style == 4. && (counter || a >= cut && x < -1.6) {
                    -4.5
                } else {
                    2.
                },
            )
        }
        match zone as i32 {
            2 if a > fork - 145. && a < fork && train(eta(1270.)) => lane = Some(4.5),
            4 => {
                if let Some((i, &mark)) = CRANES
                    .iter()
                    .enumerate()
                    .find(|&(_, d)| *d > a && *d - a < 89.)
                {
                    lane = Some(if crane(i, eta(mark)).0 > 0. {
                        -4.6
                    } else {
                        4.6
                    })
                }
            }
            5 if a > 1810. && a < 2485. => {
                let mut best = -1e9;
                for l in [-6., 0., 6.] {
                    let mut room = 120. - (x - l).abs();
                    for (d, c) in cars(t) {
                        if l == c && (-4.0..=105.).contains(&(d - a)) {
                            room = room.min(d - a)
                        }
                    }
                    if room > best {
                        lane = Some(l);
                        best = room
                    }
                }
            }
            9 if a > 1430. && a < 1742. => lane = GATES.iter().find(|g| g.0 > a).map(|g| g.1),
            8 if a > 2150.
                && a < 2355.
                && risk
                && (eta(2330.) * std::f64::consts::PI / 11.).cos() > 0. =>
            {
                lane = Some(14.)
            }
            10 if a > 2190. && a < 2290. && risk => lane = Some(5.2),
            _ => {}
        }
        if express > 0. && (88.0..258.).contains(&a) && risk {
            lane = Some(if 14.85 + 3.1 * (eta(221.) * 2.15).sin() > 15. {
                11.8
            } else {
                18.3
            })
        }
        if split > 0. {
            lane = Some(
                4.75 * if commit > 0. && x != 0. {
                    x.signum()
                } else if slot % 2. == 1. {
                    1.
                } else {
                    -1.
                },
            )
        }
        r[18] = f64::from(lane.is_some());
        r[19] = lane.unwrap_or_default();
    }
    true
}
/// Resolve longitudinal contact using one immutable snapshot for the whole field.
pub fn advance(p: &mut [f64]) -> bool {
    let (rows, tail) = p.as_chunks_mut::<12>();
    if !tail.is_empty() || rows.len() > 16 {
        return false;
    }
    let mut snapshot = [[0.; 12]; 16];
    snapshot[..rows.len()].copy_from_slice(rows);
    let count = rows.len();
    for (i, r) in rows.iter_mut().enumerate() {
        let [d, x, speed, air, drag, pace, lap, mode, gear, _, _, _] = snapshot[i];
        if lap <= 0. || speed < 0. || !(1.0..=5.).contains(&gear) || gear.fract() != 0. {
            return false;
        }
        if mode == 2. {
            continue;
        }
        if mode == 1. {
            r[2] = (speed - 12. * DT).max(15.);
            r[0] += r[2] * DT;
            continue;
        }
        if air == 0. {
            let gears = [0., 17., 30., 44., 59.];
            if gear < 5. && speed >= gears[gear as usize] {
                r[8] += 1.;
                r[9] = 0.17
            } else if gear > 1. && speed < gears[gear as usize - 1] - 2.5 {
                r[8] -= 1.;
                r[9] = 0.14
            }
            r[2] = (speed - DT * drag).max(0.);
        }
        r[0] += r[2] * DT * pace;
        for (j, b) in snapshot[..count].iter().enumerate() {
            if i == j || b[7] != 0. || (x - b[1]).abs() > 2.35 {
                continue;
            }
            let gap = (b[0] - d + lap * 0.5).rem_euclid(lap) - lap * 0.5;
            if gap > 0. && gap < 4.4 + r[2] * DT {
                r[0] = r[0].min(d + (gap - 4.4).max(0.));
                r[2] = r[2].min(b[2]);
                r[10] = 1.;
            }
        }
    }
    true
}
