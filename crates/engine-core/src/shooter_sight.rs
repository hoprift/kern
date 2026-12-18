//! Resolve cover and posed target candidates without depending on the renderer.
use glam::DVec3;

fn wall(origin: DVec3, dir: DVec3, bounds: &[f64]) -> Option<f64> {
    let (mut near, mut far) = (0.0_f64, f64::INFINITY);
    for axis in 0..3 {
        let a = bounds[axis] - origin[axis];
        let b = bounds[axis + 3] - origin[axis];
        if dir[axis] == 0. {
            if a > 0. || b < 0. {
                return None;
            }
        } else {
            let (a, b) = (a / dir[axis], b / dir[axis]);
            near = near.max(a.min(b));
            far = far.min(a.max(b));
            if near > far {
                return None;
            }
        }
    }
    Some(near)
}

fn disc(origin: DVec3, dir: DVec3, row: &[f64]) -> Option<f64> {
    let center = DVec3::from_slice(&row[1..]);
    let normal = DVec3::from_slice(&row[4..]);
    let dot = dir.dot(normal);
    if dot.abs() < 1e-6 {
        return None;
    }
    let d = (center - origin).dot(normal) / dot;
    ((origin + d * dir).distance_squared(center) <= row[7] * row[7]).then_some(d)
}

/// Header: origin, unit direction, range. Op 0 appends AABBs (min, max).
/// Op 1 reserves two outputs (signed ID, head) then appends 8-value records.
/// Positive IDs are triangle hits, negative IDs are oriented target discs.
/// Op 2 tests whether nearby cover blocks the eye-to-reticle segment.
/// Op 3 filters world AABBs (min, max, candidate flag) against the covered ray.
pub fn shooter_sight(op: u32, p: &mut [f64]) -> bool {
    if !p.iter().all(|n| n.is_finite()) {
        return false;
    }
    if op == 2 && p.len() == 2 {
        p[1] = f64::from(p[1] < p[0].min(1.5) && p[1] + 0.002 < p[0]);
        return true;
    }
    if p.len() < 7 {
        return false;
    }
    let origin = DVec3::from_slice(p);
    let dir = DVec3::from_slice(&p[3..]);
    let mut limit = p[6];
    match op {
        3 if (p.len() - 7).is_multiple_of(7) => {
            let rows = &mut p[7..];
            if limit < 0.
                || rows
                    .as_chunks::<7>()
                    .0
                    .iter()
                    .any(|r| (0..3).any(|i| r[i] > r[i + 3]))
            {
                return false;
            }
            for row in rows.as_chunks_mut::<7>().0 {
                row[6] = f64::from(wall(origin, dir, row).is_some_and(|t| t <= limit));
            }
            return true;
        }
        0 if (p.len() - 7).is_multiple_of(6) => {
            if dir.y < 0. {
                limit = limit.min(-origin.y / dir.y);
            }
            for bounds in p[7..].as_chunks::<6>().0 {
                if let Some(t) = wall(origin, dir, bounds) {
                    limit = limit.min(t);
                }
            }
        }
        1 if p.len() >= 9 && (p.len() - 9).is_multiple_of(8) => {
            let (mut id, mut head) = (0., 0.);
            for row in p[9..].as_chunks::<8>().0 {
                let hit = if row[0] < 0. {
                    disc(origin, dir, row)
                } else {
                    Some(row[1])
                };
                if let Some(t) = hit
                    && t >= 0.
                    && t < limit
                    && row[0] != 0.
                {
                    limit = t;
                    id = row[0];
                    head = f64::from(id > 0. && row[2] == 1.);
                }
            }
            p[7] = id;
            p[8] = head;
        }
        _ => return false,
    }
    p[6] = limit;
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filter_preserves_tangents_and_rejects_occluded_targets() {
        let mut p = [
            0., 1., 0., 0., 0., 1., 5., -1., 0., 5., 0., 2., 6., 0., -1., 0., 6., 1., 2., 7., 1.,
            1., 0., 0., 2., 2., 3., 1.,
        ];
        assert!(shooter_sight(3, &mut p));
        assert_eq!([p[13], p[20], p[27]], [1., 0., 0.]);
        assert!(!shooter_sight(3, &mut p[..27]));
        p[7] = 3.;
        assert!(!shooter_sight(3, &mut p));
    }

    #[test]
    fn parallel_slabs_and_start_inside() {
        let b = [-1., -1., -1., 1., 1., 1.];
        assert_eq!(wall(DVec3::ZERO, DVec3::Z, &b), Some(0.));
        assert_eq!(wall(DVec3::X * 2., DVec3::Z, &b), None);
        assert_eq!(wall(DVec3::Z * 4., -DVec3::Z, &b), Some(3.));
        assert!(!shooter_sight(1, &mut [0.; 10]));
        assert!(!shooter_sight(0, &mut [f64::NAN; 7]));
    }

    #[test]
    fn cover_wins_ties_and_disc_clears_head() {
        let mut p = [0.; 25];
        p[5] = 1.;
        p[6] = 4.;
        p[9..12].copy_from_slice(&[1., 4., 1.]);
        assert!(shooter_sight(1, &mut p));
        assert_eq!(p[7], 0.);
        p[6] = 10.;
        p[17..].copy_from_slice(&[-2., 0., 0., 3., 0., 0., 1., 0.5]);
        assert!(shooter_sight(1, &mut p));
        assert_eq!(p[6..9], [3., -2., 0.]);
    }
}
