//! Human drivers share a fixed grid. All results are computed from server state.
use super::DT;
const POINTS: [f64; 6] = [10., 8., 6., 4., 2., 1.];
fn fade(x: f64, lo: f64, hi: f64) -> f64 {
    let t = ((x - lo) / (hi - lo)).clamp(0., 1.);
    1. - t * t * (3. - 2. * t)
}
/// Header: lap. Rows: distance, lane, signed speed, elevation, inactive,
/// draft blocked, boosting, nitro, interpolated finish, tow, place, points.
pub fn field(p: &mut [f64]) -> bool {
    let Some((&mut lap, body)) = p.split_first_mut() else {
        return false;
    };
    let (rows, tail) = body.as_chunks_mut::<12>();
    if lap <= 10. || !tail.is_empty() || !(2..=6).contains(&rows.len()) {
        return false;
    }
    let mut grid = [[0.; 12]; 6];
    grid[..rows.len()].copy_from_slice(rows);
    let grid = &grid[..rows.len()];
    for (i, c) in rows.iter_mut().enumerate() {
        c[9..].fill(0.);
        if c[4] > 0. && c[8] == 0. {
            continue;
        }
        let mut ahead = 0;
        for (j, b) in grid.iter().enumerate() {
            if i == j || b[4] > 0. && b[8] == 0. {
                continue;
            }
            let before = if b[8] > 0. {
                c[8] == 0. || b[8] < c[8] || b[8] == c[8] && j < i
            } else {
                c[8] == 0. && (b[0] > c[0] || b[0] == c[0] && j < i)
            };
            ahead += usize::from(before);
            if c[8] > 0. || b[8] > 0. || c[5] > 0. || c[2] <= 24. || b[2] < 18. || b[3] > 0.1 {
                continue;
            }
            let gap = (b[0] - c[0] + lap * 0.5).rem_euclid(lap) - lap * 0.5;
            if gap > 5. && gap < 32. {
                c[9] = c[9].max(fade((c[1] - b[1]).abs(), 0.55, 2.1) * fade(gap, 7., 32.))
            }
        }
        if c[9] > 0.04 && c[6] == 0. {
            c[7] = (c[7] + 11. * DT * c[9]).min(100.)
        }
        c[10] = (ahead + 1) as f64;
        if c[8] > 0. {
            c[11] = POINTS[ahead]
        }
    }
    true
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stable_tie_and_disconnect() {
        let mut p = [0.; 37];
        p[0] = 1000.;
        p[9] = 50.;
        p[21] = 50.;
        p[29] = 1.;
        assert!(field(&mut p));
        assert_eq!((p[12], p[24], p[36]), (10., 8., 0.));
        p[21] = 49.99;
        assert!(field(&mut p));
        assert_eq!(p[24], 10.);
    }
    #[test]
    fn wake_wraps_and_does_not_stack() {
        let mut p = [0.; 37];
        p[0] = 1000.;
        p[1] = 995.;
        p[3] = 40.;
        p[13] = 2.;
        p[15] = 40.;
        p[25] = 2.;
        p[27] = 40.;
        assert!(field(&mut p));
        assert_eq!(p[10], 1.);
        assert_eq!(p[8], 11. * DT);
        p[6] = 1.;
        assert!(field(&mut p));
        assert_eq!(p[10], 0.);
    }
}
