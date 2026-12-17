//! Race decisions use a common start-of-tick snapshot, independent of render rate.
const DT: f64 = 1. / 120.;
const ROW: usize = 32;
fn valid(a: &[f64]) -> bool {
    a.iter().all(|n| n.is_finite() && n.abs() < 1e8)
}
fn smooth(x: f64) -> f64 {
    let t = x.clamp(0., 1.);
    t * t * (3. - 2. * t)
}
/// Header: lap, goal, time, player distance/lane/speed, top, boost cap, acceleration, brake.
/// Rows: pose, style, road samples, timers and opponent state. See gridStep in the adapter.
pub fn grid(packet: &mut [f64]) -> bool {
    if packet.len() < 10 || packet.len() > 10 + 16 * ROW || !valid(packet) {
        return false;
    }
    let (head, rows) = packet.split_at_mut(10);
    let &[lap, goal, time, pd, px, pv, top, cap, accel, brake] = &*head else {
        return false;
    };
    if lap < 10. || top <= 0. || cap < top || !rows.len().is_multiple_of(ROW) {
        return false;
    }
    let relative = |d: f64| (d + lap * 0.5).rem_euclid(lap) - lap * 0.5;
    let mut snapshot = [[0.; 3]; 16];
    for (s, r) in snapshot.iter_mut().zip(rows.as_chunks::<ROW>().0) {
        s.copy_from_slice(&r[..3]);
        if r[10] + 0.5 >= r[11] || r[2] < 0. {
            return false;
        }
    }
    let count = rows.len() / ROW;
    for (i, r) in rows.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        if r[31] != 0. {
            continue;
        }
        let [
            d,
            x,
            v,
            style,
            pace,
            grid_d,
            curve,
            ahead,
            exit,
            plan,
            lo,
            hi,
            slope,
            air,
            counter_until,
            reserve,
            turbo,
            shift,
            slip,
            roll,
            yaw,
            forced,
            target,
            block,
            center,
            safe,
            pad,
            effect,
            drift_ok,
            ..,
        ] = *r;
        let gap = relative(d - pd);
        let risk = style == 2.;
        let technician = style == 1.;
        let straight = curve.abs() < 0.004 && ahead.abs() < 0.006;
        let attack = gap < 0. && gap > -36.;
        let counter = attack && time < counter_until;
        let last = goal - d < 430.;
        let side = if i % 2 == 0 { -1. } else { 1. };
        let mut lane = side * 3.4 - (curve * 114.).clamp(-2.1, 2.1);
        let mut speed = plan.min(top);
        let reckless = risk && (time * 1.6).sin() > 0.64;
        if style == 0. && gap > 6. && gap < 23. {
            lane = px.clamp(-5., 5.)
        }
        if technician {
            lane = (-curve * 340. + exit * 170.).clamp(-4.7, 4.7);
            if !straight {
                speed = (speed * 1.065).min(top)
            }
        }
        if risk {
            lane *= 1.24;
            if curve.abs() > 0.011 && reckless {
                lane = curve.signum() * 6.8;
                speed *= 0.83
            }
        }
        if style == 4. && gap < -10. && gap > -30. {
            lane = px
        }
        if counter && gap < -7. {
            lane = px + if px > 0. { -3.4 } else { 3.4 }
        }
        speed = (speed * pace).min(top);
        let deploy = counter || last || (style != 3. && (attack || risk && d > 280.));
        let nitro = turbo <= 0. && reserve > 0. && straight && air == 0. && deploy;
        if nitro {
            r[15] = (reserve - DT).max(0.);
            speed = (speed + cap - top).min(cap)
        }
        r[16] = (turbo - DT).max(0.);
        r[29] = f64::from(turbo > 0. || nitro);
        let mut nearest = 28.;
        let mut blocker = None;
        for [od, ox, ov] in snapshot[..count].iter().copied().chain([[pd, px, pv]]) {
            let delta = relative(od - d);
            if delta > 0. && delta < nearest && (ox - x).abs() < 2.7 {
                nearest = delta;
                blocker = Some((ox, ov))
            }
        }
        if let Some((bx, bv)) = blocker {
            let clearance = if risk { 2.65 } else { 3.5 };
            lane = bx + if bx > 0. { -clearance } else { clearance };
            if nearest < 7. && (bx - x).abs() < 2.35 {
                speed = speed.min(bv)
            }
        } else if curve.abs() < 0.009 {
            if effect > 0. && (pad - x).abs() < 3.5 {
                lane = pad
            }
            if effect < 0. && (pad - lane).abs() < 1.9 {
                lane = pad + if pad > 0. { -3. } else { 3. }
            }
        }
        if block != 0. && ((lane - center).abs() < safe || (x - center).abs() < safe) {
            lane = center
                + safe
                    * if center.abs() > 1.6 {
                        -center.signum()
                    } else if x == center {
                        side
                    } else {
                        (x - center).signum()
                    }
        }
        for (j, &[od, ox, _]) in snapshot[..count].iter().enumerate() {
            if i != j && relative(od - d).abs() < 5. {
                lane = if ox > x {
                    lane.min(ox - 2.5)
                } else {
                    lane.max(ox + 2.5)
                }
            }
        }
        if forced != 0. {
            lane = target
        }
        let drift = air == 0. && v > 31. && curve.abs() > 0.009 && drift_ok > 0.;
        let over = drift && reckless;
        if over {
            lane = if curve > 0. { hi } else { lo }
        }
        r[30] = f64::from(over);
        let wanted = if drift {
            -curve.signum()
                * if over {
                    0.46
                } else if technician {
                    0.26
                } else {
                    0.15
                }
        } else {
            0.
        };
        let damp = |a: f64, b: f64, k: f64| a + (b - a) * (1. - (-k * DT).exp());
        r[18] = damp(slip, wanted, 6.);
        r[19] = damp(roll, -r[18] * 0.19, 7.);
        let step = DT * smooth((d - grid_d - 40.) / 50.) * if risk { 7. } else { 5. };
        if air == 0. && gap.abs() > 5. {
            r[1] = x + (lane.clamp(lo + 0.25, hi - 0.25) - x).clamp(-step, step)
        }
        r[20] = damp(yaw, r[18] + (r[1] - x).atan2(DT * (v + 15.)), 7.);
        r[1] = r[1].clamp(lo, hi);
        r[17] = (shift - DT).max(0.);
        if air == 0. {
            let tow = if counter && gap < -5. && (r[1] - px).abs() < 2.1 {
                4.
            } else {
                0.
            };
            let thrust = if r[17] < 0.085 {
                accel * (1. - 0.82 * (v / 74.).powf(1.55))
            } else {
                -6.
            };
            let power = if turbo > 0. {
                11.
            } else if nitro {
                18.
            } else {
                0.
            };
            r[2] = (v + DT * (thrust * pace + tow - 9.81 * slope + power))
                .min(speed)
                .max(v - DT * brake)
                .max(0.);
        }
    }
    valid(rows)
}

/// Item rows: kind, distance, lane, initial speed, lift, age, direction, lateral speed,
/// height, radius, throttle, brake. Powered cars use speed in slot 3.
pub fn items(rows: &mut [f64]) -> bool {
    if !rows.len().is_multiple_of(12) || !valid(rows) {
        return false;
    }
    for r in rows.as_chunks_mut::<12>().0 {
        let [kind, d, x, v, lift, age, back, dx, _, _, gas, brake] = *r;
        if !matches!(kind, 0. | 1. | 2. | 3. | 4.) || v < 0. || age < 0. {
            return false;
        }
        if kind >= 3. {
            let speed = if kind == 3. {
                100.
            } else if brake > 0. {
                (v - 32. * DT).max(0.)
            } else if gas > 0. {
                v.max((v + 55. * gas * DT).min(78.))
            } else {
                (v - 6. * DT).max(0.)
            };
            r[1] = d + speed * age.min(DT);
            r[3] = speed;
            continue;
        }
        r[5] = age + DT;
        let u = (r[5] / 0.48).min(1.);
        if kind == 1. {
            r[1] = d + DT * if back != 0. { -76. } else { (v + 32.).max(76.) };
            r[2] = x + dx * DT;
            r[8] = 0.85 + (r[5] * 9.).sin().abs() * 0.85 + lift * (1. - u);
            r[9] = 1.;
        } else {
            r[1] = d + (0.48 - age).clamp(0., DT) * if back != 0. { -34. } else { v + 34. };
            r[8] = (1. - u) * (1. + lift) + (u * std::f64::consts::PI).sin() * 4. + 0.08;
            r[9] = if kind == 2. && u == 1. { 6. } else { 2.4 };
        }
    }
    true
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid_state() {
        assert!(!grid(&mut [0.; 42]));
        assert!(!items(&mut [f64::NAN; 12]));
        assert!(!items(&mut [0.; 11]));
    }
    #[test]
    fn rocket_and_ball() {
        let mut p = [0.; 24];
        p[0] = 3.;
        p[5] = DT / 2.;
        p[12] = 1.;
        p[18] = 1.;
        assert!(items(&mut p));
        assert_eq!(p[1], 100. * (DT / 2.));
        assert!(p[13] < 0.);
    }
}
