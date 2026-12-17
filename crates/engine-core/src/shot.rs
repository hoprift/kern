//! Ray queries against a read-only, posed triangle snapshot.
use glam::DVec3;

fn nearest(
    faces: &[f64],
    origin: DVec3,
    dir: DVec3,
    mut limit: f64,
    cover_only: bool,
) -> (f64, f64) {
    let mut tag = 0.;
    for face in faces.as_chunks::<10>().0 {
        if cover_only && face[0] != 3. {
            continue;
        }
        let a = DVec3::from_slice(&face[1..]);
        let ab = DVec3::from_slice(&face[4..]) - a;
        let ac = DVec3::from_slice(&face[7..]) - a;
        let p = dir.cross(ac);
        let det = ab.dot(p);
        if det <= 1e-14 {
            continue;
        }
        let offset = origin - a;
        let u = offset.dot(p);
        if u < 0. || u > det {
            continue;
        }
        let q = offset.cross(ab);
        let v = dir.dot(q);
        if v < 0. || u + v > det {
            continue;
        }
        let t = ac.dot(q) / det;
        if t >= 0. && (t < limit || (t == limit && face[0] == 3.)) {
            limit = t;
            tag = face[0];
        }
    }
    (limit, tag)
}

/// Faces: tag (1 body, 2 head, 3 cover) and three world vertices.
/// Queries: origin, direction, eye, eye flag, then output point and tag (4 eye blocked).
pub fn shot_batch(faces: &[f64], queries: &mut [f64]) -> bool {
    if !faces.len().is_multiple_of(10)
        || !queries.len().is_multiple_of(14)
        || faces.len() > 1_000_000
        || queries.len() > 14 * 1024
        || faces.len() / 10 * (queries.len() / 14) > 8_000_000
        || faces.iter().any(|v| !v.is_finite() || v.abs() > 1e7)
        || faces
            .as_chunks::<10>()
            .0
            .iter()
            .any(|f| !matches!(f[0], 1. | 2. | 3.))
        || queries.as_chunks::<14>().0.iter().any(|r| {
            r[..10].iter().any(|v| !v.is_finite() || v.abs() > 1e7)
                || !matches!(r[9], 0. | 1.)
                || DVec3::from_slice(&r[3..]).length_squared() < 1e-20
        })
    {
        return false;
    }
    for r in queries.as_chunks_mut::<14>().0 {
        let origin = DVec3::from_slice(r);
        let dir = DVec3::from_slice(&r[3..]).normalize();
        let floor = if dir.y < 0. {
            (-origin.y / dir.y).clamp(0., 125.)
        } else {
            125.
        };
        let (distance, mut tag) = nearest(faces, origin, dir, floor, false);
        let mut point = origin + dir * distance;
        if r[9] > 0. {
            let eye = DVec3::from_slice(&r[6..]);
            let delta = point - eye;
            if let Some(axis) = delta.try_normalize() {
                let reach = delta.length().min(1.5);
                let (block, _) = nearest(faces, eye, axis, reach, true);
                if block < reach && block + 0.002 < delta.length() {
                    point = eye + axis * block;
                    tag = 4.;
                }
            }
        }
        r[10..13].copy_from_slice(&point.to_array());
        r[13] = tag;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_invalid_second_ray_before_writing_first() {
        let mut rays = [0.; 28];
        rays[5] = -1.;
        let before = rays;
        assert!(!shot_batch(&[], &mut rays));
        assert_eq!(rays, before);
    }
    #[test]
    fn moving_cover_and_backfaces() {
        let mut ray = [0.; 14];
        ray[5] = -1.;
        let mut faces = [
            2., -1., -1., -3., 1., -1., -3., 0., 1., -3., 3., -1., -1., -1., 1., -1., -1., 0., 1.,
            -1.,
        ];
        assert!(shot_batch(&faces, &mut ray));
        assert_eq!(ray[13], 3.);
        faces.swap(11, 14);
        assert!(shot_batch(&faces, &mut ray));
        assert_eq!(ray[13], 2.);
    }
}
