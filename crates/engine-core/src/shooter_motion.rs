//! Arena movement shared by the browser and authoritative server.
use glam::DVec3;
const R: f64 = 0.34;
const STEP: f64 = 0.36;
const EPS: f64 = 1e-6;
type Box3 = [f64; 6];

fn approach(value: f64, target: f64, rate: f64, h: f64) -> f64 {
    let delta = target - value;
    if delta.abs() < 0.04 {
        target
    } else {
        value + (delta * -(-45. * h).exp_m1()).clamp(-rate * h, rate * h)
    }
}
fn smooth(t: f64) -> f64 {
    let t = t.clamp(0., 1.);
    t * t * (3. - 2. * t)
}
fn overlaps(b: &Box3, p: DVec3) -> bool {
    let x = p.x - p.x.clamp(b[0], b[3]);
    let z = p.z - p.z.clamp(b[2], b[5]);
    x * x + z * z < R * R - EPS
}
fn clear(boxes: &[Box3], p: DVec3, height: f64) -> bool {
    !boxes
        .iter()
        .any(|b| b[4] > p.y + EPS && b[1] < p.y + height - EPS && overlaps(b, p))
}
fn mantle_target(boxes: &[Box3], p: DVec3, dir: DVec3, base: f64, min_z: f64) -> Option<DVec3> {
    for b in boxes {
        let [lx, ly, lz, hx, hy, hz] = *b;
        if !(0.58..=1.72).contains(&(hy - base))
            || hy <= p.y + 0.08
            || hx - lx < 0.6
            || hz - lz < 0.6
            || !overlaps(b, p + dir * 0.23)
        {
            continue;
        }
        let x = (p.x + dir.x * 0.84).min(hx - 0.3).max(lx + 0.3);
        let z = (p.z + dir.z * 0.84).min(hz - 0.3).max(lz + 0.3);
        let end = DVec3::new(x, hy, z);
        if ly > base + STEP
            && !boxes
                .iter()
                .any(|o| o[1] <= base + STEP && (o[4] - ly).abs() < 0.02 && overlaps(o, end))
        {
            continue;
        }
        let travel = (x - p.x).hypot(z - p.z);
        if x.abs() > 16. - R
            || z < min_z + R
            || z > 21. - R
            || travel > 1.05
            || (end - p).dot(dir) < travel * 0.86
        {
            continue;
        }
        // Test the lift first, then the whole standing volume through the landing.
        if clear(boxes, p, hy - p.y + 1.8)
            && !boxes.iter().any(|o| {
                o[4] > hy + EPS
                    && o[1] < hy + 1.8 - EPS
                    && o[0] < p.x.max(x) + R
                    && o[3] > p.x.min(x) - R
                    && o[2] < p.z.max(z) + R
                    && o[5] > p.z.min(z) - R
            })
        {
            return Some(end);
        }
    }
    None
}

fn horizontal(
    boxes: &[Box3],
    p: &mut DVec3,
    v: &mut DVec3,
    grounded: bool,
    h: f64,
    height: f64,
    min_z: f64,
) -> bool {
    // Bound spatial travel as well as time, including after a large correction.
    let count = (v.x.hypot(v.z) * h / (R * 0.5)).ceil().max(1.) as u32;
    if count > 64 {
        v.x = 0.;
        v.z = 0.;
        return true;
    }
    let mut wall = false;
    for _ in 0..count {
        wall |= move_slice(boxes, p, v, grounded, h / f64::from(count), height, min_z);
    }
    wall
}

fn move_slice(
    boxes: &[Box3],
    p: &mut DVec3,
    v: &mut DVec3,
    grounded: bool,
    h: f64,
    height: f64,
    min_z: f64,
) -> bool {
    let mut wall = false;
    p.x += v.x * h;
    p.z += v.z * h;
    if grounded {
        let mut step = p.y;
        for b in boxes {
            if b[4] > step && b[4] <= p.y + STEP && overlaps(b, *p) {
                step = b[4]
            }
        }
        if step > p.y && clear(boxes, p.with_y(step), height) {
            p.y = step
        }
    }
    for _ in 0..4 {
        let mut changed = false;
        for b in boxes {
            if b[4] <= p.y + EPS || b[1] >= p.y + height - EPS || !overlaps(b, *p) {
                continue;
            }
            let x = p.x - p.x.clamp(b[0], b[3]);
            let z = p.z - p.z.clamp(b[2], b[5]);
            let d = x.hypot(z);
            // Inside a box there is no radial normal. Exit via the nearest face.
            let (normal, penetration) = if d == 0. {
                let (depth, axis) = [
                    (p.x - b[0], -DVec3::X),
                    (b[3] - p.x, DVec3::X),
                    (p.z - b[2], -DVec3::Z),
                    (b[5] - p.z, DVec3::Z),
                ]
                .into_iter()
                .min_by(|a, b| a.0.total_cmp(&b.0))
                .unwrap();
                (axis, R + depth)
            } else {
                (DVec3::new(x / d, 0., z / d), R - d)
            };
            *p += normal * penetration;
            let into = normal.dot(*v).min(0.);
            wall |= into < 0.;
            *v -= normal * into;
            changed = true;
        }
        if !changed {
            break;
        }
    }
    if p.x.abs() > 16. - R {
        wall = true;
        p.x = p.x.signum() * (16. - R);
        v.x = 0.;
    }
    if p.z > 21. - R || p.z < min_z + R {
        wall = true;
        p.z = p.z.clamp(min_z + R, 21. - R);
        v.z = 0.;
    }
    wall
}
fn vertical(
    boxes: &[Box3],
    p: &mut DVec3,
    v: &mut DVec3,
    grounded: bool,
    h: f64,
    height: f64,
) -> Option<f64> {
    let snap = if grounded { STEP } else { 0. };
    let mut floor: f64 = 0.;
    let mut ceiling = f64::INFINITY;
    for b in boxes {
        if !overlaps(b, *p) {
            continue;
        }
        if b[4] <= p.y + EPS {
            floor = floor.max(b[4]);
        }
        if b[1] >= p.y + height - EPS {
            ceiling = ceiling.min(b[1]);
        }
    }
    p.y += (v.y - 12. * h) * h;
    v.y -= 24. * h;
    if p.y + height > ceiling {
        p.y = ceiling - height;
        v.y = 0.;
    }
    if p.y <= floor + snap + EPS && v.y <= 0. {
        let fall = -v.y;
        p.y = floor;
        v.y = 0.;
        Some(fall)
    } else {
        None
    }
}

fn steer(v: &mut DVec3, dir: DVec3, h: f64, target: f64, grounded: bool, wall: bool) {
    let speed = v.x.hypot(v.z);
    if dir == DVec3::ZERO {
        if grounded && speed > 0. {
            let brake = approach(speed, 0., 84., h) / speed;
            v.x *= brake;
            v.z *= brake;
        }
    } else if wall {
        let ax = dir.x * target - v.x;
        let az = dir.z * target - v.z;
        let blend = (((if grounded { 76. } else { 34. }) * h) / ax.hypot(az)).min(1.);
        v.x += ax * blend;
        v.z += az * blend;
    } else {
        let along = v.dot(dir);
        let across = v.z * dir.x - v.x * dir.z;
        let cap = speed.max(target);
        let ground_rate = if along < 0. {
            112. + 13. * smooth(-along / 5.3)
        } else if along > target {
            68.
        } else {
            60. + 5. * smooth((target - along) / 5.3)
        };
        let air_rate = if along < 0. { 42. } else { 34. };
        let forward = if grounded {
            approach(along, target, ground_rate, h)
        } else {
            approach(along, cap, air_rate, h)
        };
        let lateral = approach(across, 0., if grounded { 94. } else { 19. }, h);
        let next_sq = forward * forward + lateral * lateral;
        let scale = if next_sq > cap * cap {
            cap / next_sq.sqrt()
        } else {
            1.
        };
        v.x = (dir.x * forward - dir.z * lateral) * scale;
        v.z = (dir.z * forward + dir.x * lateral) * scale;
    }
}

/// 64 f64s: pose/velocity 0..6, posture 6..14, timers/ledge 14..34,
/// dt/yaw/aim/side/back/jump/duck/silent/sprint/minZ 34..44, events 44..64.
/// Boxes are consecutive min.xyz, max.xyz in the original Forma order.
pub fn shooter_motion(packet: &mut [f64], boxes: &[f64]) -> bool {
    let (boxes, extra) = boxes.as_chunks::<6>();
    if packet.len() != 64
        || !extra.is_empty()
        || packet[..44].iter().any(|a| !a.is_finite() || a.abs() > 1e8)
        || packet[34] < 0.
        || packet[43] > 20.
        || packet[20] < 0.
        || !(0.0..=1.).contains(&packet[11])
        || boxes
            .iter()
            .any(|b| b.iter().any(|a| !a.is_finite()) || b[0] > b[3] || b[1] > b[4] || b[2] > b[5])
    {
        return false;
    }
    let (s, events) = packet.split_at_mut(44);
    events.fill(0.);
    let mut out = events.iter_mut();
    let mut emit = |id: f64| {
        if let Some(e) = out.next() {
            *e = id
        }
    };
    let mut p = DVec3::from_slice(s);
    let mut v = DVec3::from_slice(&s[3..]);
    let mut grounded = s[6] != 0.;
    let mut sprinting = s[7] != 0.;
    let mut slide = s[8] != 0.;
    let mut sneak = s[9] != 0.;
    let mut silent = s[10] != 0.;
    let mut crouch = s[11];
    let mut mantle = s[12];
    let mut land = s[13];
    let mut origin = DVec3::from_slice(&s[14..]);
    let mut ledge = DVec3::from_slice(&s[17..]);
    let mut duration = s[20];
    let mut base = s[21];
    let mut reach = s[22];
    let held = s[23] as u8;
    let mut buffer = s[24];
    let mut grace = s[25];
    let mut slide_buffer = s[26];
    let mut slide_time = s[27];
    let mut cooldown = s[28];
    let mut stride = s[29];
    let mut impact = s[30];
    let mut age = s[31];
    let mut wall = s[32] != 0.;
    let dt = s[34].min(0.15);
    let yaw = s[35];
    let aim = s[36].clamp(0., 1.);
    let x = s[37].clamp(-1., 1.);
    let z = s[38].clamp(-1., 1.);
    let jump = s[39] != 0.;
    let pressed = s[40] != 0.;
    let quiet = s[41] != 0.;
    let sprint = s[42] != 0.;
    // Preserve the original boolean sprint. Games may select a fixed movement profile.
    let sprint_speed = match s[42] {
        2. => 8.2, // Light equipment
        3. => 7.5, // Standard equipment
        _ => 8.6,
    };
    let min_z = s[43];
    let mut release = pressed && held & 4 != 0;
    let stand = jump && held & 1 == 0 && grounded && !slide && (crouch > 0. || pressed && !release);
    if stand {
        release = pressed;
        buffer = 0.;
        reach = 0.;
    }
    let duck = pressed && !release;
    let side = if duck || quiet { x } else { x * 0.85 };
    let moving = x != 0. || z != 0.;
    let length = if moving { side.hypot(z) } else { 1. };
    let speed_scale = if moving { length / x.hypot(z) } else { 1. };
    let (sin, cos) = yaw.sin_cos();
    let dir = DVec3::new(side * cos + z * sin, 0., z * cos - side * sin) / length;
    if jump && held & 1 == 0 && duration == 0. && !stand {
        buffer = 0.14
    }
    if !duck || quiet || duration > 0. {
        slide_buffer = 0.;
    } else if held & 2 == 0 {
        slide_buffer = 0.12
    }
    s[23] = f64::from(u8::from(jump) | (u8::from(duck) << 1) | (u8::from(release) << 2));
    let count = (dt * 120.).ceil() as u32;
    let h = dt / f64::from(count.max(1));
    for _ in 0..count {
        cooldown -= h;
        if land > 0. {
            age += h;
            land = impact * (1. - smooth(age / (0.09 + 0.1 * impact)));
        }
        sprinting = false;
        if duration == 0. {
            grace = if grounded { 0.1 } else { grace - h };
            if buffer > 0. && grace > 0. {
                reach = 0.35;
                base = p.y;
            }
            if !jump || duck || z >= 0. || crouch > 0. {
                reach = 0.;
            }
            if reach > 0. {
                reach -= h;
                if let Some(end) = mantle_target(boxes, p, dir, base, min_z) {
                    origin = p;
                    ledge = end;
                    duration = 0.21 + 0.145 * (end.y - p.y);
                    grounded = false;
                    sneak = false;
                    slide = false;
                    silent = false;
                    reach = 0.;
                    buffer = 0.;
                    grace = 0.;
                    slide_time = 0.;
                    stride = 0.;
                    impact = 0.;
                    land = 0.;
                    age = 0.;
                    v = DVec3::ZERO;
                    emit(3.);
                }
            }
        }
        if duration > 0. {
            mantle = (mantle + h / duration).min(1.);
            let lift = smooth(mantle / 0.58);
            p = origin.lerp(ledge, smooth((mantle - 0.58) / 0.42));
            p.y = (1. - lift) * origin.y + lift * ledge.y;
            if mantle >= 1. {
                p = ledge;
                duration = 0.;
                grounded = true;
                mantle = 0.;
                impact = 0.26;
                land = impact;
                age = 0.;
            }
            continue;
        }
        if buffer > 0. && grace > 0. {
            buffer = 0.;
            grace = 0.;
            slide_time = 0.;
            impact = 0.;
            land = 0.;
            age = 0.;
            v.y = 8.4;
            grounded = false;
            emit(1.);
        }
        buffer -= h;
        let speed = v.x.hypot(v.z);
        if slide_buffer > 0. && grounded {
            slide_buffer = 0.;
            if cooldown <= 0. && speed > 6. {
                slide_time = 0.78;
                cooldown = 1.1;
                let boost = (11. / speed).min(1.28);
                v.x *= boost;
                v.z *= boost;
                emit(4.);
            }
        }
        slide_buffer -= h;
        if !duck || quiet || !grounded || speed < 3.2 {
            slide_time = 0.;
        }
        slide = slide_time > 0.;
        slide_time -= h;
        let next = (crouch + if duck { 10. } else { -7. } * h).clamp(0., 1.);
        if duck || crouch == 0. || clear(boxes, p, 1.8 - next * 0.62) {
            crouch = next
        }
        let height = 1.8 - crouch * 0.62;
        if slide {
            let turn = 2.1 * h;
            let angle = if moving {
                (v.x * dir.z - v.z * dir.x)
                    .atan2(v.dot(dir))
                    .clamp(-turn, turn)
            } else {
                0.
            };
            let scale = 1. - 9. * h / v.x.hypot(v.z);
            let (sn, cs) = angle.sin_cos();
            let vx = v.x;
            v.x = (vx * cs - v.z * sn) * scale;
            v.z = (vx * sn + v.z * cs) * scale;
        } else {
            let low = duck || crouch > 0.25;
            sprinting = sprint && !low && !quiet && moving;
            let pace = if low {
                2.2
            } else if quiet {
                2.8
            } else {
                (if sprinting { sprint_speed } else { 5.3 }) * speed_scale
            };
            let target = if sprinting {
                pace
            } else {
                pace * (1. - 0.4 * aim)
            };
            steer(&mut v, dir, h, target, grounded, wall);
        }
        wall = horizontal(boxes, &mut p, &mut v, grounded, h, height, min_z);
        let fall = vertical(boxes, &mut p, &mut v, grounded, h, height);
        grounded = fall.is_some();
        if let Some(fall) = fall {
            reach = 0.;
            if fall > 3.2 {
                impact = ((fall - 2.5) / 7.).clamp(0., 1.);
                land = impact;
                age = 0.;
                emit(2.);
            }
        }
        sneak = grounded && !slide && (duck || crouch > 0.25);
        silent = grounded && quiet;
        let pace = v.x.hypot(v.z);
        if !grounded || slide || silent || pace < 0.4 {
            stride = 0.;
        } else {
            stride += pace * h;
            let distance = if sneak { 0.9 } else { 1.15 } + pace * 0.095;
            if stride > distance {
                stride -= distance;
                emit(5.);
            }
        }
    }
    p.write_to_slice(s);
    v.write_to_slice(&mut s[3..]);
    for (dest, state) in s[6..11]
        .iter_mut()
        .zip([grounded, sprinting, slide, sneak, silent])
    {
        *dest = f64::from(state);
    }
    s[11..14].copy_from_slice(&[crouch, mantle, land]);
    origin.write_to_slice(&mut s[14..]);
    ledge.write_to_slice(&mut s[17..]);
    s[20..23].copy_from_slice(&[duration, base, reach]);
    s[24..33].copy_from_slice(&[
        buffer,
        grace,
        slide_buffer,
        slide_time,
        cooldown,
        stride,
        impact,
        age,
        f64::from(wall),
    ]);
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    fn spawn() -> [f64; 64] {
        let mut p = [0.; 64];
        p[2] = 17.;
        p[6] = 1.;
        p[34] = 1. / 120.;
        p[38] = -1.;
        p[43] = -21.;
        p
    }
    #[test]
    fn invalid_inputs_do_not_mutate_player() {
        let mut p = spawn();
        let old = p;
        assert!(!shooter_motion(&mut p, &[1., 0., 0., 0., 0., 0.]));
        assert!(!shooter_motion(&mut p, &[1.; 5]));
        assert!(!shooter_motion(&mut p[..63], &[]));
        assert_eq!(p, old);
        p[35] = f64::NAN;
        assert!(!shooter_motion(&mut p, &[]));
    }
    #[test]
    fn predicted_state_replays_from_mid_jump() {
        let mut p = spawn();
        p[39] = 1.;
        assert!(shooter_motion(&mut p, &[]));
        assert_eq!(p[44], 1.);
        let mut replay = spawn();
        replay[..34].copy_from_slice(&p[..34]);
        replay[39] = 1.;
        let mut land = 0;
        for _ in 0..120 {
            assert!(shooter_motion(&mut p, &[]));
            assert!(shooter_motion(&mut replay, &[]));
            assert_eq!(p, replay);
            assert_ne!(p[44], 1.);
            if p[44] == 2. {
                land += 1;
            }
        }
        assert_eq!(land, 1);
    }
    #[test]
    fn high_speed_slide_and_embedded_start() {
        let wall = [[-0.01, 0., -4., 0.01, 3., 4.]];
        let mut p = DVec3::new(-1., 0., 0.);
        let mut v = DVec3::new(240., 0., 3.);
        assert!(horizontal(
            &wall,
            &mut p,
            &mut v,
            true,
            1. / 120.,
            1.7,
            -21.
        ));
        assert!((p.x + 0.35).abs() < EPS && v.x == 0. && v.z == 3.);
        p.x = 0.005;
        horizontal(&wall, &mut p, &mut v, true, 0., 1.7, -21.);
        assert!((p.x - 0.35).abs() < EPS);
    }

    #[test]
    fn step_requires_headroom_and_descends_without_falling() {
        let stair = [0., 0., -1., 1., 0.3, 1.];
        let mut p = DVec3::new(-0.35, 0., 0.);
        let mut v = DVec3::X * 4.;
        horizontal(
            &[stair, [-1., 1.85, -1., 1., 3., 1.]],
            &mut p,
            &mut v,
            true,
            0.01,
            1.7,
            -21.,
        );
        assert_eq!(p.y, 0.);
        v.x = 4.;
        horizontal(&[stair], &mut p, &mut v, true, 0.01, 1.7, -21.);
        assert_eq!(p.y, 0.3);
        assert!(vertical(&[], &mut p, &mut v, true, 0.01, 1.7).is_some());
        assert_eq!(p.y, 0.);
    }

    #[test]
    fn thin_wall_stops_sprint_even_after_frame_stall() {
        let mut p = spawn();
        p[34] = 0.5;
        p[42] = 1.;
        let wall = [-1., 0., 14.99, 1., 2., 15.];
        for _ in 0..6 {
            assert!(shooter_motion(&mut p, &wall));
        }
        assert!((p[2] - 15.34).abs() < EPS);
    }
}
