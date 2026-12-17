use super::DT;
/// Apply steering and exit assistance after sampling the destination branch.
pub fn steer(p: &mut [f64]) -> bool {
    let (rows, tail) = p.as_chunks_mut::<12>();
    if !tail.is_empty() {
        return false;
    }
    for r in rows {
        let [
            kind,
            v,
            x,
            left,
            right,
            input,
            remaining,
            gear,
            shift,
            advice,
            _,
            _,
        ] = *r;
        if right - left < 1.8 || v < 0. || !matches!(gear, -1. | 1. | 2. | 3. | 4. | 5.) {
            return false;
        }
        let axis = if kind == 3. { 0. } else { input };
        let target = 0_f64.clamp(left + 0.9, right - 0.9);
        r[2] = if axis != 0. {
            x + axis * v.min(13.) * DT
        } else {
            super::damp(x, target, 2.8)
        }
        .clamp(left, right);
        r[5] = axis;
        r[10] = axis * 0.1;
        r[11] = f64::from(kind == 3. || v > 55.);
        let gear = gear.max(1.) as usize;
        let gears = [0., 17., 30., 44., 59.];
        r[7] = gear as f64;
        r[8] = (shift - DT).max(0.);
        if gear < 5 && v >= gears[gear] {
            r[7] += 1.;
            r[8] = 0.17
        }
        if r[7] > 1. && v < gears[r[7] as usize - 1] - 2.5 {
            r[7] -= 1.;
            r[8] = 0.14
        }
        if remaining <= DT + 1e-8 {
            r[1] = v.min(advice.max(35.))
        }
    }
    true
}
fn random(seed: &mut f64) -> f64 {
    *seed = f64::from(
        (*seed as u32)
            .wrapping_mul(1664525)
            .wrapping_add(1013904223),
    );
    *seed / 4294967296.
}
// Header: time, lap, seed, car count, throw input, five selection weights.
// Car: d,x,v,lift,inactive,item,slow,release,power,remaining,throw,back,lat,slip,lo,hi.
pub fn collect(p: &mut [f64], humans: bool) -> bool {
    if p.len() < 10
        || !(1.0..=16.).contains(&p[3])
        || p[3].fract() != 0.
        || p[1] <= 0.
        || p[5..10].iter().sum::<f64>() != 100.
    {
        return false;
    }
    let n = p[3] as usize * 16;
    if p.len() < 10 + n {
        return false;
    }
    let (h, data) = p.split_at_mut(10);
    let (cars, boxes) = data.split_at_mut(n);
    let (boxes, rest) = boxes.as_chunks_mut::<3>();
    if !rest.is_empty() {
        return false;
    }
    let driver = cars[0];
    let lap = h[1];
    h[0] += DT;
    let time = h[0];
    for (i, c) in cars.as_chunks_mut::<16>().0.iter_mut().enumerate() {
        c[10] = -1.;
        if c[8] >= 0. {
            c[9] -= DT;
            if c[9] <= 1e-8 {
                c[8] = -1.;
                c[9] = 0.
            }
            continue;
        }
        if c[4] > 0. {
            continue;
        }
        if c[6] > 0. {
            c[6] = (c[6] - DT).max(0.);
            c[2] *= (-DT * 0.65).exp()
        }
        if c[5] >= 0. {
            if i == 0 && h[4] != 0. || !humans && i > 0 && time >= c[7] {
                let kind = c[5];
                c[5] = -1.;
                if kind >= 3. {
                    c[8] = kind;
                    c[9] = if kind == 3. { 2.4 } else { 5. };
                    c[6] = 0.
                } else {
                    c[10] = kind;
                    c[11] = f64::from(if i == 0 {
                        h[4] < 0.
                    } else {
                        (driver - c[0] + lap * 0.5).rem_euclid(lap) < lap * 0.5
                    })
                }
            }
            continue;
        }
        if c[3] > 2.2 {
            continue;
        }
        for (j, b) in boxes.iter_mut().enumerate() {
            if b[2] > time
                || (c[0].rem_euclid(lap) - b[0]).abs() >= 2.6
                || (c[1] - b[1]).abs() >= 2.1
            {
                continue;
            }
            if !humans && i > 0 && j == 1 && c[0] < lap {
                break;
            }
            b[2] = time + 3.;
            let mut roll = (random(&mut h[2]) * 100.).floor();
            for (k, &weight) in h[5..10].iter().enumerate() {
                if roll < weight {
                    c[5] = k as f64;
                    break;
                }
                roll -= weight
            }
            c[7] = time + 0.65 + random(&mut h[2]) * 1.3;
            break;
        }
    }
    h[4] = 0.;
    true
}
// Shots: kind,d,x,height,radius,age,velocity,limits,divider,owner,hit mask,expired.
pub fn hits(p: &mut [f64], humans: bool) -> bool {
    if p.len() < 2 || !(1.0..=16.).contains(&p[0]) || p[0].fract() != 0. || p[1] <= 0. {
        return false;
    }
    let lap = p[1];
    let n = p[0] as usize * 16;
    if p.len() < 2 + n {
        return false;
    }
    let (cars, shots) = p[2..].split_at_mut(n);
    let (shots, rest) = shots.as_chunks_mut::<13>();
    if !rest.is_empty() {
        return false;
    }
    for s in shots.iter_mut().rev() {
        if !matches!(s[0], 0. | 1. | 2.) || s[7] > s[8] {
            return false;
        }
        let ball = s[0] == 1.;
        if ball && (s[2] < s[7] || s[2] > s[8]) {
            s[2] = s[2].clamp(s[7], s[8]);
            s[6] *= -1.
        }
        s[12] = f64::from(s[5] > [5., 3., 2.4][s[0] as usize]);
        if !ball && s[5] < 0.48 {
            continue;
        }
        for (i, c) in cars.as_chunks_mut::<16>().0.iter_mut().enumerate() {
            let bit = 1u32 << i;
            if s[10] == i as f64
                || s[11] as u32 & bit != 0
                || c[8] >= 0.
                || c[4] > 0.
                || s[9] > 0. && s[2] * c[1] < 0.
            {
                continue;
            }
            let gap = (c[0] - s[1] + lap * 0.5).rem_euclid(lap) - lap * 0.5;
            if (c[3] - s[3]).abs() > s[4] + 1. || gap.hypot(c[1] - s[2]) > s[4] + 1.3 {
                continue;
            }
            if c[14] > c[15] {
                return false;
            }
            let side = if c[1] >= s[2] { 1. } else { -1. };
            c[2] *= [0.74, 0.84, 0.65][s[0] as usize];
            if s[0] == 2. {
                c[6] = 1.1
            } else if humans || i == 0 {
                c[12] += side * if ball { 17. } else { 10. };
                if !ball {
                    c[13] = side * 0.65
                }
            } else {
                c[1] = (c[1] + side * 2.).clamp(c[14], c[15])
            }
            c[10] = s[0];
            s[11] += f64::from(bit)
        }
    }
    true
}
