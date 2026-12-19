//! Continuous contact with the actual triangles, including rims of missing cells.
use super::{Heightfield, closest_on_triangle, ray_triangle};
use glam::{DVec3, Vec3};

type Impact = (f32, Vec3, Vec3);

// Include both neighbours when the expanded segment touches a grid line.
fn cells(lo: f32, hi: f32, origin: f32, cell: f32, count: u32) -> std::ops::Range<u32> {
    let start = (((lo - origin) / cell).ceil() as u32).saturating_sub(1);
    let end = (((hi - origin) / cell).floor() + 1.) as u32;
    start..end.min(count - 1)
}

impl Heightfield {
    /// Direction is normalised by Engine::query. The returned point lies on
    /// the terrain, while distance is measured along the path of the centre.
    pub(crate) fn cast_sphere(&self, p: Vec3, d: Vec3, range: f32, r: f32) -> Option<Impact> {
        let end = p + d * range;
        if p.y.min(end.y) - r > self.bounds.max.y {
            return None;
        }
        if self.inside(p.x, p.z) && !self.is_hole(p.x, p.z) {
            let h = self.height_at(p.x, p.z);
            if p.y <= h {
                return Some((0., p.with_y(h), self.normal_at(p.x, p.z)));
            }
        }
        let mut best: Option<Impact> = None;
        // Clip the swept segment to each expanded row before visiting columns.
        // This keeps long diagonal casts from scanning the bounding rectangle.
        for j in cells(
            p.z.min(end.z) - r,
            p.z.max(end.z) + r,
            self.origin.y,
            self.cell,
            self.nz,
        ) {
            let limit = best.map_or(range, |v| v.0);
            let mut first = 0.;
            let mut last = limit;
            if d.z != 0. {
                let z = self.origin.y + j as f32 * self.cell;
                let a = (z - r - p.z) / d.z;
                let b = (z + self.cell + r - p.z) / d.z;
                first = a.min(b).max(0.);
                last = a.max(b).min(limit);
                if first > last {
                    continue;
                }
            }
            let x0 = p.x + d.x * first;
            let x1 = p.x + d.x * last;
            for i in cells(
                x0.min(x1) - r,
                x0.max(x1) + r,
                self.origin.x,
                self.cell,
                self.nx,
            ) {
                if self.cell_is_hole(i, j) {
                    continue;
                }
                for tri in self.triangles(i, j) {
                    let limit = best.map_or(range, |v| v.0);
                    let end_y = p.y + d.y * limit;
                    if tri.iter().all(|v| v.y < p.y.min(end_y) - r)
                        || tri.iter().all(|v| v.y > p.y.max(end_y) + r)
                    {
                        continue;
                    }
                    if let Some(hit) = triangle(p, d, limit, r, tri)
                        && best.is_none_or(|b| {
                            hit.0 < b.0
                                || (hit.0 == 0.
                                    && p.distance_squared(hit.1) < p.distance_squared(b.1))
                        })
                    {
                        best = Some(hit);
                    }
                }
            }
        }
        best
    }
}

// First intersection with a ball, also used in the plane perpendicular to
// an edge. Double precision protects grazing contacts on long casts.
fn entry(offset: DVec3, velocity: DVec3, r: f64) -> Option<f32> {
    let a = velocity.length_squared();
    let b = offset.dot(velocity);
    if b >= 0. || a == 0. {
        return None;
    }
    let c = offset.length_squared() - r * r;
    let disc = b * b - a * c;
    if disc < 0. || c < 0. {
        return None;
    }
    Some((c / (-b + disc.sqrt())) as f32)
}

fn triangle(p: Vec3, d: Vec3, limit: f32, r: f32, tri: [Vec3; 3]) -> Option<Impact> {
    let [a, b, c] = tri;
    let n = (c - a).cross(b - a).normalize();
    let q = closest_on_triangle(p, tri);
    if p.distance_squared(q) <= r * r {
        return Some((0., q, (p - q).try_normalize().unwrap_or(n)));
    }
    if limit == 0. {
        return None;
    }
    // Sweep the leading surface point against the triangle plane.
    let normal = if d.dot(n) > 0. { -n } else { n };
    let start = p - normal * r;
    if let Some(t) = ray_triangle(start, d, tri)
        && t >= 0.
        && t <= limit
    {
        return Some((t, start + d * t, normal));
    }
    // The remaining boundary consists of finite edge cylinders and vertex balls.
    let mut best = None;
    let mut take = |t: f32, q: Vec3| {
        if t <= limit && best.is_none_or(|b: Impact| t < b.0) {
            let v = p + d * t - q;
            best = Some((t, q, v.try_normalize().unwrap_or(n)));
        }
    };
    let velocity = d.as_dvec3();
    for (u, v) in [(a, b), (b, c), (c, a)] {
        let offset = p.as_dvec3() - u.as_dvec3();
        if let Some(t) = entry(offset, velocity, r.into()) {
            take(t, u);
        }
        let edge = v.as_dvec3() - u.as_dvec3();
        let axis = edge.normalize();
        let perpendicular = |v: DVec3| v - axis * v.dot(axis);
        if let Some(t) = entry(perpendicular(offset), perpendicular(velocity), r.into()) {
            let along = (offset + velocity * f64::from(t)).dot(axis);
            if (0.0..=edge.length()).contains(&along) {
                take(t, u + (axis * along).as_vec3());
            }
        }
    }
    best
}

#[cfg(test)]
mod tests;
