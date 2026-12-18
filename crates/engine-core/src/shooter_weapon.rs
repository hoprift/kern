//! Shooter rules shared between native simulation and the browser adapter.
use glam::{DQuat, DVec3};

/// Linear attenuation between the two weapon-specific distance thresholds.
pub fn damage_at(base: f64, distance: f64, start: f64, end: f64, min_factor: f64) -> u16 {
    let t = ((distance - start) / (end - start)).clamp(0., 1.);
    (base * (1. - t * (1. - min_factor))).round() as u16
}

const SWEEP: [f64; 16] = [
    0.04, 0.12, 0.19, 0.28, 0.32, 0.18, -0.08, -0.29, -0.42, -0.45, -0.28, -0.12, 0.08, 0.28, 0.37,
    0.31,
];

// age, step, vertical and horizontal impulse, displayed x/y, kick or dt, aim
fn recoil(push: bool, p: &mut [f64]) -> bool {
    if p.len() != 8 || p[0] < 0. || p[1] < 0. || p[1].fract() != 0. || p[6] < 0. {
        return false;
    }
    if push {
        let step = if p[0] > 0.28 { 0 } else { p[1] as usize };
        let force = p[6] * (1. - 0.38 * p[7]);
        let phase = if step < 16 { step } else { 6 + (step - 6) % 10 };
        p[3] = (p[3] + force * SWEEP[phase]).clamp(-0.045, 0.045);
        p[2] = (p[2] + force * if step < 5 { 1. } else { 0.72 }).min(0.13);
        p[0] = 0.;
        p[1] = step as f64 + 1.;
    } else {
        let dt = p[6];
        p[0] += dt;
        // Integrate the camera follower against the decaying kick analytically.
        let release = (p[0] - 0.13).clamp(0., dt);
        let hold = (-32. * (dt - release)).exp();
        let decay = (-9. * release).exp();
        let follow = (-32. * release).exp();
        for (target, view) in [(2, 5), (3, 4)] {
            let at_release = p[target] + (p[view] - p[target]) * hold;
            p[view] = at_release * follow + p[target] * (32. / 23.) * (decay - follow);
            p[target] *= decay;
        }
    }
    true
}

// hip, focused, aim, speed, grounded, sneak, melee
fn spread(p: &mut [f64]) -> bool {
    if p.len() != 7 {
        return false;
    }
    let speed = (p[3] / 8.6).min(1.);
    let aim = p[2].clamp(0., 1.);
    let base = (1. - aim) * p[0] + p[1] * aim;
    p[0] = if p[6] != 0. {
        0.
    } else if p[4] == 0. {
        base + 0.064 + 0.018 * speed
    } else if p[5] != 0. {
        base * 0.72
    } else {
        base + 0.026 * speed.powi(2)
    };
    true
}

// The caller supplies both samples, keeping randomness out of the core.
fn scatter(p: &mut [f64]) -> bool {
    if p.len() != 6 || p[4..].iter().any(|u| !(0.0..=1.0).contains(u)) {
        return false;
    }
    let direction = DVec3::from_slice(p);
    let tangent = if direction.y.abs() > 0.99 {
        DVec3::X
    } else {
        DVec3::Y
    }
    .cross(direction)
    .normalize_or_zero();
    let bitangent = direction.cross(tangent);
    let phi = p[4] * std::f64::consts::TAU;
    let z = 1. - p[5] * (1. - p[3].cos());
    let r = (1. - z * z).max(0.).sqrt();
    let result = direction * z + tangent * (r * phi.cos()) + bitangent * (r * phi.sin());
    p[..3].copy_from_slice(&result.to_array());
    true
}

// Header: slot, primary, secondary, knife, draw, reload, argument, argument, event.
// Per weapon: slot (one-based), capacity, draw duration, reload duration, stock.
fn loadout(op: u32, p: &mut [f64]) -> bool {
    if p.len() < 14 || !(p.len() - 9).is_multiple_of(5) {
        return false;
    }
    let n = (p.len() - 9) / 5;
    let valid = |id: f64| id.fract() == 0. && id >= 0. && id < n as f64;
    let item = |id: f64| 9 + 5 * id as usize;
    if !matches!(p[0], 0. | 1. | 2.) || !p[1..4].iter().copied().all(valid) {
        return false;
    }
    let slot = p[0] as usize;
    let w = item(p[slot + 1]);
    if p[w + 2] <= 0. || (p[5] > 0. && p[w + 3] <= 0.) {
        return false;
    }
    p[8] = 0.;
    match op {
        5 => {
            p[0] = 0.;
            p[4] = 1.;
            p[5] = 0.;
            for weapon in p[9..].as_chunks_mut::<5>().0 {
                weapon[4] = weapon[1]
            }
        }
        6 => {
            if !valid(p[6]) || !valid(p[7]) || p[item(p[6])] != 1. || p[item(p[7])] != 2. {
                return false;
            }
            if slot < 2 && p[slot + 1] != p[slot + 6] {
                p[4] = 0.;
                p[5] = 0.;
            }
            p.copy_within(6..8, 1);
        }
        7 => {
            if p[6] == p[0] || !matches!(p[6], 0. | 1. | 2.) {
                return false;
            }
            p[0] = p[6];
            p[4] = 0.;
            p[5] = 0.;
            p[8] = 1.;
        }
        8 | 9 => {
            if p[5] != 0. || p[4] < 1. {
                return false;
            }
            if op == 9 && slot == 2 {
                p[8] = 4.;
            } else if op == 9 && p[w + 4] > 0. {
                p[w + 4] -= 1.;
                p[8] = 3.;
            } else if p[w + 4] < p[w + 1] && p[w + 3] > 0. {
                p[5] = f64::EPSILON;
                p[8] = 2.;
            } else {
                return false;
            }
        }
        10 => {
            if p[6] < 0. {
                return false;
            }
            p[4] = (p[4] + p[6] / p[w + 2]).min(1.);
            if p[5] > 0. {
                p[5] += p[6] / p[w + 3];
                if p[5] >= 1. - 1e-9 {
                    p[w + 4] = p[w + 1];
                    p[5] = 0.;
                }
            }
        }
        _ => return false,
    }
    true
}

// Eye, camera quaternion, ray origin, one to ten impacts. Output angle and strength.
fn near_miss(p: &mut [f64]) -> bool {
    if !(13..=40).contains(&p.len())
        || !(p.len() - 10).is_multiple_of(3)
        || p[7..].iter().any(|v| v.abs() >= 200.)
    {
        return false;
    }
    let start = DVec3::from_slice(&p[7..]);
    let chest = DVec3::from_slice(p) - start - DVec3::Y * 0.4;
    let rotation = DQuat::from_slice(&p[3..]).conjugate();
    if !rotation.is_normalized() {
        return false;
    }
    let mut closest = 1.65;
    let mut angle = 0.;
    for end in p[10..].as_chunks::<3>().0 {
        let dir = DVec3::from_slice(end) - start;
        let axis = dir.normalize_or_zero();
        let along = chest.dot(axis);
        if along <= 0. || along >= dir.length() {
            continue;
        }
        let offset = axis * along - chest;
        let distance = offset.length();
        if distance < closest {
            closest = distance;
            let local = rotation * offset;
            angle = (-local.y).atan2(local.x);
        }
    }
    p[0] = angle;
    p[1] = 1. - closest / 1.65;
    true
}

/// Packet operations: damage, push/update recoil, spread, scatter, restart,
/// equip, switch, reload, shoot, advance loadout and near miss.
pub fn shooter_weapon(op: u32, p: &mut [f64]) -> bool {
    if p.iter().any(|v| !v.is_finite() || v.abs() > 1e12) {
        return false;
    }
    match op {
        0 if p.len() == 5 && p[3] > p[2] => {
            p[0] = damage_at(p[0], p[1], p[2], p[3], p[4]).into();
            true
        }
        1 | 2 => recoil(op == 1, p),
        3 => spread(p),
        4 => scatter(p),
        5..=10 => loadout(op, p),
        11 => near_miss(p),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_invalid_packets() {
        for op in 0..=12 {
            assert!(!shooter_weapon(op, &mut []));
            assert!(!shooter_weapon(op, &mut [f64::NAN; 8]));
        }
        assert!(!shooter_weapon(4, &mut [0., 1., 0., 0.1, -1., 0.]));
    }
    #[test]
    fn wall_precedes_listener() {
        let mut ray = [0., 0.4, 5., 0., 0., 0., 1., 0., 0., 0., 0., 0., 4.];
        assert!(shooter_weapon(11, &mut ray));
        assert_eq!(ray[1], 0.);
        ray[1] = 0.4;
        ray[12] = 6.;
        assert!(shooter_weapon(11, &mut ray));
        assert_eq!(ray[1], 1.);
    }
    #[test]
    fn damage_and_spread() {
        assert_eq!(damage_at(55., 0., 1.85, 1.9, 0.), 55);
        assert_eq!(damage_at(55., 1.9, 1.85, 1.9, 0.), 0);
        let mut p = [0.1, 0., 0.5, 8.6, 1., 1., 0.];
        assert!(shooter_weapon(3, &mut p));
        assert_eq!(p[0], 0.05 * 0.72);
    }
}

#[test]
fn recoil_recovery_is_frame_rate_independent() {
    let run = |fps: u32| {
        let mut p = [1., 0., 0., 0., 0., 0., 0.02, 0.];
        assert!(recoil(true, &mut p));
        p[6] = 1. / f64::from(fps);
        for _ in 0..fps / 2 {
            assert!(recoil(false, &mut p));
        }
        p[5]
    };
    assert!((run(30) - run(144)).abs() < 1e-12);
}
