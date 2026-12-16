//! Convex hull built from a point cloud (Forma `convex` colliders: wedges,
//! stair ramps). Faces are found by brute force over point triples, which is
//! fine for the small hulls Forma exports (6 points) and bounded by
//! [`MAX_HULL_POINTS`].

use glam::Vec3;

use super::{Aabb, Contact, ShapeError};

/// Upper bound for hull input points (O(n⁴) construction).
pub const MAX_HULL_POINTS: usize = 64;

/// Planar face: `normal · x = d`, outside is `normal · x > d`.
#[derive(Debug, Clone, PartialEq)]
struct Face {
    normal: Vec3,
    d: f32,
    /// Vertices ordered counter-clockwise around `normal`.
    verts: Vec<Vec3>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ConvexHull {
    points: Vec<Vec3>,
    faces: Vec<Face>,
    bounds: Aabb,
    eps: f32,
}

impl ConvexHull {
    /// Builds the hull. Fails for non-finite input, fewer than four
    /// non-coplanar points or more than [`MAX_HULL_POINTS`] points.
    pub fn new(input: &[Vec3]) -> Result<Self, ShapeError> {
        if input.len() > MAX_HULL_POINTS {
            return Err(ShapeError::TooManyPoints);
        }
        if input.iter().any(|p| !p.is_finite()) {
            return Err(ShapeError::NonFinite);
        }
        let mut points: Vec<Vec3> = Vec::with_capacity(input.len());
        let (mut min, mut max) = (Vec3::splat(f32::INFINITY), Vec3::splat(f32::NEG_INFINITY));
        for &p in input {
            min = min.min(p);
            max = max.max(p);
        }
        let extent = (max - min).max_element();
        if !extent.is_finite() || extent <= 0.0 {
            return Err(ShapeError::Degenerate);
        }
        let eps = extent * 1e-4;
        for &p in input {
            if !points.iter().any(|q| q.distance_squared(p) <= eps * eps) {
                points.push(p);
            }
        }
        let n = points.len();
        let mut faces: Vec<Face> = Vec::new();
        for i in 0..n {
            for j in i + 1..n {
                for k in j + 1..n {
                    let normal = (points[j] - points[i]).cross(points[k] - points[i]);
                    let Some(mut normal) = normal.try_normalize() else {
                        continue;
                    };
                    let mut d = normal.dot(points[i]);
                    let (mut above, mut below) = (false, false);
                    for p in &points {
                        let s = normal.dot(*p) - d;
                        above |= s > eps;
                        below |= s < -eps;
                    }
                    if above && below {
                        continue; // not a supporting plane
                    }
                    if above {
                        normal = -normal;
                        d = -d;
                    }
                    if faces
                        .iter()
                        .any(|f| f.normal.dot(normal) > 1.0 - 1e-5 && (f.d - d).abs() <= eps)
                    {
                        continue;
                    }
                    let verts = ordered_face_points(&points, normal, d, eps);
                    if verts.len() >= 3 {
                        faces.push(Face { normal, d, verts });
                    }
                }
            }
        }
        // A closed 3D hull has at least four faces (tetrahedron).
        if faces.len() < 4 {
            return Err(ShapeError::Degenerate);
        }
        Ok(Self {
            points,
            faces,
            bounds: Aabb { min, max },
            eps,
        })
    }

    pub fn points(&self) -> &[Vec3] {
        &self.points
    }

    pub fn bounds(&self) -> Aabb {
        self.bounds
    }

    pub fn face_count(&self) -> usize {
        self.faces.len()
    }

    /// Face outline segments (shared edges appear twice), for debug drawing.
    pub fn edges(&self) -> impl Iterator<Item = (Vec3, Vec3)> + '_ {
        self.faces.iter().flat_map(|f| {
            let n = f.verts.len();
            (0..n).map(move |i| (f.verts[i], f.verts[(i + 1) % n]))
        })
    }

    /// Largest signed plane distance (≤ 0 inside) and the face it belongs to.
    fn signed_distance(&self, p: Vec3) -> (f32, usize) {
        let mut best = (f32::NEG_INFINITY, 0);
        for (i, f) in self.faces.iter().enumerate() {
            let s = f.normal.dot(p) - f.d;
            if s > best.0 {
                best = (s, i);
            }
        }
        best
    }

    pub fn contains(&self, p: Vec3) -> bool {
        self.signed_distance(p).0 <= self.eps
    }

    /// Closest surface point for a point outside the hull.
    fn closest_point_outside(&self, p: Vec3) -> Vec3 {
        let mut best = p;
        let mut best_d = f32::INFINITY;
        for f in &self.faces {
            let s = f.normal.dot(p) - f.d;
            if s <= 0.0 {
                continue; // the closest point lies on a face that sees p
            }
            let proj = p - f.normal * s;
            let candidate = if inside_polygon(proj, f) {
                proj
            } else {
                let n = f.verts.len();
                let mut c = f.verts[0];
                let mut cd = f32::INFINITY;
                for i in 0..n {
                    let q = closest_on_segment(p, f.verts[i], f.verts[(i + 1) % n]);
                    let d = q.distance_squared(p);
                    if d < cd {
                        cd = d;
                        c = q;
                    }
                }
                c
            };
            let d = candidate.distance_squared(p);
            if d < best_d {
                best_d = d;
                best = candidate;
            }
        }
        best
    }

    /// Sphere at `p` with `radius` against the hull.
    pub fn contact_sphere(&self, p: Vec3, radius: f32) -> Option<Contact> {
        let (s, face) = self.signed_distance(p);
        if s >= radius {
            return None;
        }
        if s <= 0.0 {
            // Centre inside: leave through the closest face.
            return Some(Contact {
                normal: self.faces[face].normal,
                depth: radius - s,
            });
        }
        let q = self.closest_point_outside(p);
        let d = p - q;
        let dist = d.length();
        if dist >= radius {
            return None;
        }
        Some(Contact {
            normal: if dist > 1e-6 {
                d / dist
            } else {
                self.faces[face].normal
            },
            depth: radius - dist,
        })
    }

    /// Distance along a normalised ray (0 if starting inside).
    pub fn raycast(&self, origin: Vec3, dir: Vec3) -> Option<f32> {
        let (mut t0, mut t1) = (0.0_f32, f32::INFINITY);
        for f in &self.faces {
            let denom = f.normal.dot(dir);
            let num = f.d - f.normal.dot(origin);
            if denom.abs() < 1e-9 {
                if num < 0.0 {
                    return None; // parallel and outside
                }
                continue;
            }
            let t = num / denom;
            if denom < 0.0 {
                t0 = t0.max(t);
            } else {
                t1 = t1.min(t);
            }
            if t0 > t1 {
                return None;
            }
        }
        Some(t0)
    }
}

fn ordered_face_points(points: &[Vec3], normal: Vec3, d: f32, eps: f32) -> Vec<Vec3> {
    let mut verts: Vec<Vec3> = points
        .iter()
        .copied()
        .filter(|p| (normal.dot(*p) - d).abs() <= eps)
        .collect();
    if verts.len() < 3 {
        return verts;
    }
    let centroid = verts.iter().copied().sum::<Vec3>() / verts.len() as f32;
    let u = (verts[0] - centroid).normalize_or(normal.any_orthonormal_vector());
    let v = normal.cross(u);
    verts.sort_by(|a, b| {
        let (da, db) = (*a - centroid, *b - centroid);
        da.dot(v)
            .atan2(da.dot(u))
            .total_cmp(&db.dot(v).atan2(db.dot(u)))
    });
    // Drop collinear middle points so edges are true polygon edges.
    let mut out: Vec<Vec3> = Vec::with_capacity(verts.len());
    let n = verts.len();
    for i in 0..n {
        let (prev, cur, next) = (verts[(i + n - 1) % n], verts[i], verts[(i + 1) % n]);
        if (cur - prev).cross(next - cur).length() > eps * eps {
            out.push(cur);
        }
    }
    out
}

fn inside_polygon(p: Vec3, f: &Face) -> bool {
    let n = f.verts.len();
    (0..n).all(|i| {
        let (a, b) = (f.verts[i], f.verts[(i + 1) % n]);
        (b - a).cross(p - a).dot(f.normal) >= -1e-6
    })
}

pub(super) fn closest_on_segment(p: Vec3, a: Vec3, b: Vec3) -> Vec3 {
    let ab = b - a;
    let len_sq = ab.length_squared();
    if len_sq <= 1e-12 {
        return a;
    }
    a + ab * ((p - a).dot(ab) / len_sq).clamp(0.0, 1.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Forma-style wedge (ramp): 6 points, rising along +Z… like `wedgePoints`.
    fn wedge() -> ConvexHull {
        let w = 2.0;
        let h = 1.0;
        let d = 4.0;
        let mut pts = Vec::new();
        for x in [-w / 2.0, w / 2.0] {
            pts.push(Vec3::new(x, 0.0, -d / 2.0));
            pts.push(Vec3::new(x, 0.0, d / 2.0));
            pts.push(Vec3::new(x, h, -d / 2.0));
        }
        ConvexHull::new(&pts).unwrap()
    }

    #[test]
    fn wedge_has_five_faces() {
        let h = wedge();
        assert_eq!(h.face_count(), 5);
        assert_eq!(h.edges().count(), 3 + 3 + 4 + 4 + 4);
        assert!(h.contains(Vec3::new(0.0, 0.2, 0.0)));
        assert!(!h.contains(Vec3::new(0.0, 0.9, 1.5))); // above the slope
    }

    #[test]
    fn sphere_on_slope_gets_slope_normal() {
        let h = wedge();
        // Slope plane through (z=-2,y=1) and (z=2,y=0): normal ∝ (0, 4, 1).
        let n = Vec3::new(0.0, 4.0, 1.0).normalize();
        let on_surface = Vec3::new(0.0, 0.5, 0.0);
        let c = h.contact_sphere(on_surface + n * 0.4, 0.5).unwrap();
        assert!(c.normal.distance(n) < 1e-4, "{:?}", c.normal);
        assert!((c.depth - 0.1).abs() < 1e-4);
        assert!(h.contact_sphere(on_surface + n * 0.6, 0.5).is_none());
    }

    #[test]
    fn edge_and_inside_contacts() {
        let h = wedge();
        // Near the vertical back edge corner (x = 1, z = -2), outside both faces.
        let p = Vec3::new(1.3, 0.5, -2.3);
        let c = h.contact_sphere(p, 0.5).unwrap();
        let expected = Vec3::new(0.3, 0.0, -0.3);
        assert!(c.normal.distance(expected.normalize()) < 1e-4);
        assert!((c.depth - (0.5 - expected.length())).abs() < 1e-4);
        // Deep inside near the bottom: pushed down (bottom face is closest).
        let c = h.contact_sphere(Vec3::new(0.0, 0.05, 1.0), 0.1).unwrap();
        assert_eq!(c.normal, Vec3::NEG_Y);
        assert!((c.depth - 0.15).abs() < 1e-5);
    }

    #[test]
    fn raycast_hits_slope() {
        let h = wedge();
        let t = h.raycast(Vec3::new(0.0, 5.0, 0.0), Vec3::NEG_Y).unwrap();
        assert!((t - 4.5).abs() < 1e-4);
        assert!(h.raycast(Vec3::new(5.0, 5.0, 0.0), Vec3::NEG_Y).is_none());
        assert_eq!(h.raycast(Vec3::new(0.0, 0.1, 0.0), Vec3::X), Some(0.0));
    }

    #[test]
    fn invalid_hulls_are_rejected() {
        let flat = [Vec3::ZERO, Vec3::X, Vec3::Z, Vec3::new(1.0, 0.0, 1.0)];
        assert_eq!(ConvexHull::new(&flat), Err(ShapeError::Degenerate));
        assert_eq!(ConvexHull::new(&[Vec3::NAN; 4]), Err(ShapeError::NonFinite));
        assert_eq!(
            ConvexHull::new(&[Vec3::ZERO; 65]),
            Err(ShapeError::TooManyPoints)
        );
        assert_eq!(
            ConvexHull::new(&[Vec3::ONE; 4]),
            Err(ShapeError::Degenerate)
        );
    }
}
