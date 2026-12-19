//! Terrain heightfield with exactly the surface Forma renders and uses for
//! its own queries (`forma-terrain.js`, `TerrainData.heightAt/normalAt`):
//! vertex `(i, j)` lies at `origin + (i, j) * cell`, heights are row-major
//! (`j * nx + i`), every cell is split along the diagonal (i,j)–(i+1,j+1);
//! the triangle with `fx >= fz` uses h00, h10, h11.

mod sweep;

use glam::{Vec2, Vec3};

use super::convex::closest_on_segment;
use super::{Aabb, Contact, ShapeError};
use crate::hash::Fnv1a;

#[derive(Debug, Clone, PartialEq)]
pub struct Heightfield {
    nx: u32,
    nz: u32,
    cell: f32,
    origin: Vec2,
    heights: Vec<f32>,
    /// One byte per cell (`(nx-1) * (nz-1)`), non-zero = hole.
    holes: Option<Vec<u8>>,
    bounds: Aabb,
    digest: u64,
}

impl Heightfield {
    pub fn new(
        nx: u32,
        nz: u32,
        cell: f32,
        origin: Vec2,
        heights: Vec<f32>,
        holes: Option<Vec<u8>>,
    ) -> Result<Self, ShapeError> {
        if nx < 2
            || nz < 2
            || cell.is_nan()
            || cell <= 0.0
            || !cell.is_finite()
            || !origin.is_finite()
        {
            return Err(ShapeError::InvalidSize);
        }
        let count = nx as usize * nz as usize;
        if heights.len() != count {
            return Err(ShapeError::SizeMismatch);
        }
        if holes
            .as_ref()
            .is_some_and(|h| h.len() != (nx as usize - 1) * (nz as usize - 1))
        {
            return Err(ShapeError::SizeMismatch);
        }
        if heights.iter().any(|h| !h.is_finite()) {
            return Err(ShapeError::NonFinite);
        }
        let (lo, hi) = heights
            .iter()
            .fold((f32::INFINITY, f32::NEG_INFINITY), |(a, b), &h| {
                (a.min(h), b.max(h))
            });
        let size = Vec2::new((nx - 1) as f32, (nz - 1) as f32) * cell;
        let mut h = Fnv1a::new();
        h.write_u64(u64::from(nx) << 32 | u64::from(nz));
        h.write_f32s(&[cell, origin.x, origin.y]);
        h.write_f32s(&heights);
        if let Some(holes) = &holes {
            for chunk in holes.chunks(8) {
                let mut b = [0u8; 8];
                b[..chunk.len()].copy_from_slice(chunk);
                h.write_u64(u64::from_le_bytes(b));
            }
        }
        Ok(Self {
            nx,
            nz,
            cell,
            origin,
            heights,
            holes,
            bounds: Aabb {
                min: Vec3::new(origin.x, lo, origin.y),
                max: Vec3::new(origin.x + size.x, hi, origin.y + size.y),
            },
            digest: h.finish(),
        })
    }

    pub fn bounds(&self) -> Aabb {
        self.bounds
    }

    /// Content hash (dimensions, heights, holes), computed once.
    pub fn digest(&self) -> u64 {
        self.digest
    }

    pub fn dims(&self) -> (u32, u32, f32, Vec2) {
        (self.nx, self.nz, self.cell, self.origin)
    }

    fn h(&self, i: u32, j: u32) -> f32 {
        self.heights[(j * self.nx + i) as usize]
    }

    /// Grid coordinates (u, v) clamped to the grid, the cell and the fractions.
    fn locate(&self, x: f32, z: f32) -> (u32, u32, f32, f32) {
        let mx = (self.nx - 1) as f32;
        let mz = (self.nz - 1) as f32;
        let u = ((x - self.origin.x) / self.cell).clamp(0.0, mx);
        let v = ((z - self.origin.y) / self.cell).clamp(0.0, mz);
        let i = (u.floor() as u32).min(self.nx - 2);
        let j = (v.floor() as u32).min(self.nz - 2);
        (i, j, u - i as f32, v - j as f32)
    }

    /// Whether (x, z) lies over the grid.
    pub fn inside(&self, x: f32, z: f32) -> bool {
        let u = (x - self.origin.x) / self.cell;
        let v = (z - self.origin.y) / self.cell;
        u >= 0.0 && v >= 0.0 && u <= (self.nx - 1) as f32 && v <= (self.nz - 1) as f32
    }

    fn cell_is_hole(&self, i: u32, j: u32) -> bool {
        self.holes
            .as_ref()
            .is_some_and(|h| h[(j * (self.nx - 1) + i) as usize] != 0)
    }

    pub fn is_hole(&self, x: f32, z: f32) -> bool {
        let (i, j, _, _) = self.locate(x, z);
        self.cell_is_hole(i, j)
    }

    /// Surface height (exact on the triangles, clamped at the border).
    pub fn height_at(&self, x: f32, z: f32) -> f32 {
        let (i, j, fx, fz) = self.locate(x, z);
        let (h00, h10, h01, h11) = (
            self.h(i, j),
            self.h(i + 1, j),
            self.h(i, j + 1),
            self.h(i + 1, j + 1),
        );
        if fx >= fz {
            h00 + (h10 - h00) * fx + (h11 - h10) * fz
        } else {
            h00 + (h11 - h01) * fx + (h01 - h00) * fz
        }
    }

    /// Unit normal of the triangle under (x, z).
    pub fn normal_at(&self, x: f32, z: f32) -> Vec3 {
        let (i, j, fx, fz) = self.locate(x, z);
        let c = self.cell;
        let (h00, h10, h01, h11) = (
            self.h(i, j),
            self.h(i + 1, j),
            self.h(i, j + 1),
            self.h(i + 1, j + 1),
        );
        let (dx, dz) = if fx >= fz {
            ((h10 - h00) / c, (h11 - h10) / c)
        } else {
            ((h11 - h01) / c, (h01 - h00) / c)
        };
        Vec3::new(-dx, 1.0, -dz).normalize()
    }

    /// Slope in radians at (x, z).
    pub fn slope_at(&self, x: f32, z: f32) -> f32 {
        self.normal_at(x, z).y.clamp(-1.0, 1.0).acos()
    }

    fn vertex(&self, i: u32, j: u32) -> Vec3 {
        Vec3::new(
            self.origin.x + i as f32 * self.cell,
            self.h(i, j),
            self.origin.y + j as f32 * self.cell,
        )
    }

    /// The two triangles of cell (i, j), matching `height_at`.
    fn triangles(&self, i: u32, j: u32) -> [[Vec3; 3]; 2] {
        let p00 = self.vertex(i, j);
        let p10 = self.vertex(i + 1, j);
        let p01 = self.vertex(i, j + 1);
        let p11 = self.vertex(i + 1, j + 1);
        [[p00, p10, p11], [p00, p11, p01]]
    }

    fn cell_range(
        &self,
        min_x: f32,
        min_z: f32,
        max_x: f32,
        max_z: f32,
    ) -> Option<(u32, u32, u32, u32)> {
        let mx = (self.nx - 2) as f32;
        let mz = (self.nz - 2) as f32;
        let i0 = ((min_x - self.origin.x) / self.cell).floor();
        let j0 = ((min_z - self.origin.y) / self.cell).floor();
        let i1 = ((max_x - self.origin.x) / self.cell).floor();
        let j1 = ((max_z - self.origin.y) / self.cell).floor();
        if i1 < 0.0 || j1 < 0.0 || i0 > mx || j0 > mz {
            return None;
        }
        Some((
            i0.clamp(0.0, mx) as u32,
            j0.clamp(0.0, mz) as u32,
            i1.clamp(0.0, mx) as u32,
            j1.clamp(0.0, mz) as u32,
        ))
    }

    /// Sphere vs. terrain. A centre below the surface is pushed up along the
    /// surface normal; otherwise the closest triangle point decides.
    /// Outside the grid and over holes there is no terrain.
    pub fn contact_sphere(&self, p: Vec3, radius: f32) -> Option<Contact> {
        if !self.inside(p.x, p.z) || self.is_hole(p.x, p.z) {
            return None;
        }
        if p.y - radius > self.bounds.max.y {
            return None;
        }
        let ground = self.height_at(p.x, p.z);
        if p.y <= ground {
            let n = self.normal_at(p.x, p.z);
            return Some(Contact {
                normal: n,
                depth: (ground - p.y) * n.y + radius,
            });
        }
        let (i0, j0, i1, j1) =
            self.cell_range(p.x - radius, p.z - radius, p.x + radius, p.z + radius)?;
        let mut best: Option<(f32, Vec3)> = None;
        for j in j0..=j1 {
            for i in i0..=i1 {
                if self.cell_is_hole(i, j) {
                    continue;
                }
                for tri in self.triangles(i, j) {
                    let q = closest_on_triangle(p, tri);
                    let d = q.distance_squared(p);
                    if d < radius * radius && best.is_none_or(|(bd, _)| d < bd) {
                        best = Some((d, q));
                    }
                }
            }
        }
        let (d_sq, q) = best?;
        let dist = d_sq.sqrt();
        Some(Contact {
            normal: if dist > 1e-6 {
                (p - q) / dist
            } else {
                self.normal_at(p.x, p.z)
            },
            depth: radius - dist,
        })
    }

    /// First hit of a normalised ray within `max_distance` (0 if the origin
    /// is below the surface). Walks the cells along the ray (2D DDA) and
    /// tests both triangles of each cell.
    pub fn raycast(&self, origin: Vec3, dir: Vec3, max_distance: f32) -> Option<f32> {
        if self.inside(origin.x, origin.z)
            && !self.is_hole(origin.x, origin.z)
            && origin.y <= self.height_at(origin.x, origin.z)
        {
            return Some(0.0);
        }
        // Clip the ray to the grid rectangle (XZ) and skip the part above the
        // highest point. No lower clip: the terrain is solid below its surface.
        let b = self.bounds;
        let (mut t0, mut t1) = (0.0_f32, max_distance);
        if origin.y > b.max.y {
            if dir.y >= 0.0 {
                return None;
            }
            t0 = (b.max.y - origin.y) / dir.y;
        }
        for k in [0usize, 2] {
            let (lo, hi) = (b.min[k], b.max[k]);
            if dir[k].abs() < 1e-12 {
                if origin[k] < lo || origin[k] > hi {
                    return None;
                }
            } else {
                let a = (lo - origin[k]) / dir[k];
                let c = (hi - origin[k]) / dir[k];
                t0 = t0.max(a.min(c));
                t1 = t1.min(a.max(c));
            }
        }
        if t0 > t1 {
            return None;
        }
        let start = origin + dir * t0;
        // Entering through the grid border below the surface: the terrain is
        // solid below its surface (like `contact_sphere`), so that is a hit.
        if t0 > 0.0
            && !self.is_hole(start.x, start.z)
            && start.y <= self.height_at(start.x, start.z)
        {
            return Some(t0);
        }
        let (mut i, mut j, _, _) = self.locate(start.x, start.z);
        let step = |d: f32| if d > 0.0 { 1i64 } else { -1 };
        let (si, sj) = (step(dir.x), step(dir.z));
        let next = |cell: u32, s: i64, o: f32, d: f32, base: f32| -> f32 {
            if d.abs() < 1e-12 {
                return f32::INFINITY;
            }
            let edge = base + (cell as f32 + if s > 0 { 1.0 } else { 0.0 }) * self.cell;
            (edge - o) / d
        };
        let mut tx = next(i, si, origin.x, dir.x, self.origin.x);
        let mut tz = next(j, sj, origin.z, dir.z, self.origin.y);
        let dtx = if dir.x.abs() < 1e-12 {
            f32::INFINITY
        } else {
            self.cell / dir.x.abs()
        };
        let dtz = if dir.z.abs() < 1e-12 {
            f32::INFINITY
        } else {
            self.cell / dir.z.abs()
        };
        for _ in 0..(self.nx + self.nz + 2) {
            if !self.cell_is_hole(i, j) {
                let mut hit: Option<f32> = None;
                for tri in self.triangles(i, j) {
                    if let Some(th) =
                        ray_triangle(origin, dir, tri).filter(|&th| th >= t0 - 1e-5 && th <= t1)
                    {
                        hit = Some(hit.map_or(th, |h: f32| h.min(th)));
                    }
                }
                if hit.is_some() {
                    return hit.map(|h| h.max(0.0));
                }
            }
            if tx.min(tz) > t1 {
                return None;
            }
            if tx < tz {
                let ni = i as i64 + si;
                if ni < 0 || ni > i64::from(self.nx) - 2 {
                    return None;
                }
                i = ni as u32;
                tx += dtx;
            } else {
                let nj = j as i64 + sj;
                if nj < 0 || nj > i64::from(self.nz) - 2 {
                    return None;
                }
                j = nj as u32;
                tz += dtz;
            }
        }
        None
    }
}

/// Closest point on triangle `abc` to `p` (Ericson, Real-Time Collision Detection 5.1.5).
fn closest_on_triangle(p: Vec3, [a, b, c]: [Vec3; 3]) -> Vec3 {
    let ab = b - a;
    let ac = c - a;
    let ap = p - a;
    let d1 = ab.dot(ap);
    let d2 = ac.dot(ap);
    if d1 <= 0.0 && d2 <= 0.0 {
        return a;
    }
    let bp = p - b;
    let d3 = ab.dot(bp);
    let d4 = ac.dot(bp);
    if d3 >= 0.0 && d4 <= d3 {
        return b;
    }
    let vc = d1 * d4 - d3 * d2;
    if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 {
        return closest_on_segment(p, a, b);
    }
    let cp = p - c;
    let d5 = ab.dot(cp);
    let d6 = ac.dot(cp);
    if d6 >= 0.0 && d5 <= d6 {
        return c;
    }
    let vb = d5 * d2 - d1 * d6;
    if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 {
        return closest_on_segment(p, a, c);
    }
    let va = d3 * d6 - d5 * d4;
    if va <= 0.0 && (d4 - d3) >= 0.0 && (d5 - d6) >= 0.0 {
        return closest_on_segment(p, b, c);
    }
    let denom = 1.0 / (va + vb + vc);
    a + ab * (vb * denom) + ac * (vc * denom)
}

/// Möller–Trumbore, two-sided.
fn ray_triangle(o: Vec3, d: Vec3, [a, b, c]: [Vec3; 3]) -> Option<f32> {
    let e1 = b - a;
    let e2 = c - a;
    let p = d.cross(e2);
    let det = e1.dot(p);
    if det.abs() < 1e-12 {
        return None;
    }
    let inv = 1.0 / det;
    let s = o - a;
    let u = s.dot(p) * inv;
    if !(-1e-6..=1.0 + 1e-6).contains(&u) {
        return None;
    }
    let q = s.cross(e1);
    let v = d.dot(q) * inv;
    if v < -1e-6 || u + v > 1.0 + 1e-6 {
        return None;
    }
    Some(e2.dot(q) * inv)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 5×5 grid, cell 2, origin (-4, -4): a ramp rising along +X (h = x/4 + 1)
    /// with one bump vertex at (i=2, j=2).
    fn field() -> Heightfield {
        let (nx, nz) = (5u32, 5u32);
        let mut h = Vec::new();
        for j in 0..nz {
            for i in 0..nx {
                let x = -4.0 + i as f32 * 2.0;
                let bump = if (i, j) == (2, 2) { 2.0 } else { 0.0 };
                let _ = j;
                h.push(x / 4.0 + 1.0 + bump);
            }
        }
        Heightfield::new(nx, nz, 2.0, Vec2::new(-4.0, -4.0), h, None).unwrap()
    }

    #[test]
    fn height_and_normal_match_forma_formula() {
        let f = field();
        // Plain ramp cell away from the bump: exact plane h = x/4 + 1.
        assert!((f.height_at(3.0, -3.0) - 1.75).abs() < 1e-6);
        let n = f.normal_at(3.0, -3.0);
        assert!(n.distance(Vec3::new(-0.25, 1.0, 0.0).normalize()) < 1e-6);
        // Bump vertex itself.
        assert!((f.height_at(0.0, 0.0) - 3.0).abs() < 1e-6);
        // Clamped outside the grid.
        assert_eq!(f.height_at(-100.0, -100.0), f.height_at(-4.0, -4.0));
        // Triangle split: cell (2,2) at fx=0.75,fz=0.25 uses h00,h10,h11.
        let (x, z) = (0.0 + 0.75 * 2.0, 0.0 + 0.25 * 2.0);
        let h00 = 3.0;
        let h10 = 2.0 / 4.0 + 1.0;
        let h11 = h10;
        let expected = h00 + (h10 - h00) * 0.75 + (h11 - h10) * 0.25;
        assert!((f.height_at(x, z) - expected).abs() < 1e-6);
    }

    #[test]
    fn sphere_rests_on_slope_and_is_pushed_out_from_below() {
        let f = field();
        let (x, z) = (3.0, -3.0);
        let n = f.normal_at(x, z);
        let surface = Vec3::new(x, f.height_at(x, z), z);
        let c = f.contact_sphere(surface + n * 0.3, 0.5).unwrap();
        assert!(c.normal.distance(n) < 1e-4);
        assert!((c.depth - 0.2).abs() < 1e-4);
        assert!(f.contact_sphere(surface + n * 0.6, 0.5).is_none());
        // Below the surface: pushed up along the normal.
        let c = f.contact_sphere(surface - Vec3::Y * 0.4, 0.5).unwrap();
        assert!(c.normal.distance(n) < 1e-6);
        assert!(c.depth > 0.5);
        // Outside the grid: no terrain.
        assert!(f.contact_sphere(Vec3::new(50.0, 0.0, 0.0), 1.0).is_none());
    }

    #[test]
    fn raycast_down_and_slanted() {
        let f = field();
        let t = f
            .raycast(Vec3::new(3.0, 10.0, -3.0), Vec3::NEG_Y, 100.0)
            .unwrap();
        assert!((t - (10.0 - 1.75)).abs() < 1e-4);
        // Slanted ray: hit point must lie on the surface.
        let o = Vec3::new(-3.9, 8.0, 3.7);
        let d = Vec3::new(1.0, -1.2, -0.8).normalize();
        let t = f.raycast(o, d, 100.0).unwrap();
        let p = o + d * t;
        assert!((p.y - f.height_at(p.x, p.z)).abs() < 1e-3, "{p}");
        // Ray pointing up never hits; too short ray misses.
        assert!(
            f.raycast(Vec3::new(0.0, 10.0, 0.0), Vec3::Y, 100.0)
                .is_none()
        );
        assert!(
            f.raycast(Vec3::new(3.0, 10.0, -3.0), Vec3::NEG_Y, 5.0)
                .is_none()
        );
        // Origin below the surface.
        assert_eq!(
            f.raycast(Vec3::new(3.0, 0.0, -3.0), Vec3::X, 10.0),
            Some(0.0)
        );
    }

    #[test]
    fn raycast_agrees_with_height_sampling() {
        // Dense check: rays from many directions land on the surface.
        let f = field();
        let mut rng = crate::Rng::new(5);
        for _ in 0..500 {
            let o = Vec3::new(
                rng.range(-6.0, 6.0),
                rng.range(4.0, 9.0),
                rng.range(-6.0, 6.0),
            );
            let d = Vec3::new(
                rng.range(-1.0, 1.0),
                rng.range(-1.0, -0.1),
                rng.range(-1.0, 1.0),
            )
            .normalize();
            if let Some(t) = f.raycast(o, d, 100.0) {
                let p = o + d * t;
                assert!(f.inside(p.x, p.z));
                let on_border = p.x.abs() > 4.0 - 1e-3 || p.z.abs() > 4.0 - 1e-3;
                let dy = p.y - f.height_at(p.x, p.z);
                if on_border {
                    assert!(dy < 2e-3, "border hit above surface: {o} {d} {p}");
                } else {
                    assert!(dy.abs() < 2e-3, "{o} {d} {p}");
                }
            } else {
                // Missed: the ray must leave the grid before reaching the ground.
                let mut hit_inside = false;
                for k in 0..2000 {
                    let p = o + d * (k as f32 * 0.01);
                    if f.inside(p.x, p.z) && p.y < f.height_at(p.x, p.z) - 1e-3 {
                        hit_inside = true;
                        break;
                    }
                }
                assert!(!hit_inside, "missed a hit: {o} {d}");
            }
        }
    }

    #[test]
    fn holes_and_validation() {
        let mut holes = vec![0u8; 16];
        holes[0] = 1;
        let f =
            Heightfield::new(5, 5, 2.0, Vec2::new(-4.0, -4.0), vec![0.0; 25], Some(holes)).unwrap();
        assert!(f.is_hole(-3.0, -3.0));
        assert!(f.contact_sphere(Vec3::new(-3.0, 0.0, -3.0), 0.5).is_none());
        assert!(f.contact_sphere(Vec3::new(3.0, 0.0, 3.0), 0.5).is_some());
        assert_eq!(
            Heightfield::new(1, 5, 1.0, Vec2::ZERO, vec![0.0; 5], None),
            Err(ShapeError::InvalidSize)
        );
        assert_eq!(
            Heightfield::new(2, 2, 1.0, Vec2::ZERO, vec![0.0; 3], None),
            Err(ShapeError::SizeMismatch)
        );
        assert_eq!(
            Heightfield::new(2, 2, 1.0, Vec2::ZERO, vec![f32::NAN; 4], None),
            Err(ShapeError::NonFinite)
        );
        let a = Heightfield::new(2, 2, 1.0, Vec2::ZERO, vec![0.0; 4], None).unwrap();
        let b = Heightfield::new(2, 2, 1.0, Vec2::ZERO, vec![0.0, 0.0, 0.0, 0.1], None).unwrap();
        assert_ne!(a.digest(), b.digest());
    }
}
