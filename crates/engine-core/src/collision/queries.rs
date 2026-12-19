//! Read-only world queries. Distances are in metres, normals face out of the target.
#[cfg(test)]
mod tests;
use super::StaticColliders;
use super::{Aabb, ColliderId, Shape, StaticShape, contact, ray_local_box, ray_shape};
use glam::{Quat, Vec3};

#[derive(Clone, Copy, Debug)]
pub enum Probe {
    Ray,
    Sphere(f32),
    Box(Vec3),
}

#[derive(Clone, Copy, Debug)]
pub struct Query {
    pub origin: Vec3,
    pub direction: Vec3,
    /// Zero requests an overlap at the origin.
    pub range: f32,
    pub probe: Probe,
    pub layers: u32,
    pub triggers: bool,
    pub exclude_entity: u32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hit {
    pub id: u32,
    pub entity: bool,
    pub trigger: bool,
    pub part: usize,
    pub distance: f32,
    pub point: Vec3,
    pub normal: Vec3,
}

impl StaticColliders {
    pub(crate) fn query_hits(&self, q: Query, dir: Vec3, area: Aabb, out: &mut Vec<Hit>) {
        let world = self;
        let mut visit = |i: usize| {
            let c = &world.items[i];
            if area.intersects(&c.bounds)
                && let Some((distance, point, normal)) =
                    cast(q.origin, dir, q.range, q.probe, &c.shape)
            {
                out.push(Hit {
                    id: c.id.to_bits(),
                    entity: false,
                    trigger: false,
                    part: 0,
                    distance,
                    point,
                    normal,
                });
            }
            false
        };
        if world
            .grid
            .as_ref()
            .filter(|_| !world.dirty)
            .and_then(|g| g.visit(&area, &mut visit))
            .is_none()
        {
            for i in 0..world.items.len() {
                visit(i);
            }
        }
        let Some(t) = self.terrain() else { return };
        let impact = match q.probe {
            Probe::Ray => t.raycast(q.origin, dir, q.range).map(|distance| {
                let p = q.origin + dir * distance;
                (distance, p, t.normal_at(p.x, p.z))
            }),
            Probe::Sphere(radius) => t.cast_sphere(q.origin, dir, q.range, radius),
            Probe::Box(_) => None,
        };
        if let Some((distance, point, normal)) = impact {
            out.push(Hit {
                id: ColliderId::TERRAIN.to_bits(),
                entity: false,
                trigger: false,
                part: 0,
                distance,
                point,
                normal,
            });
        }
    }
}

type Impact = (f32, Vec3, Vec3);
pub(crate) fn cast(p: Vec3, d: Vec3, max: f32, probe: Probe, s: &StaticShape) -> Option<Impact> {
    match probe {
        Probe::Ray => {
            let t = ray_shape(p, d, s)?;
            if t > max {
                return None;
            }
            let x = p + d * t;
            let n = contact(Shape::Sphere { radius: 0.001 }, x, s).map_or(-d, |c| c.normal);
            Some((t, x, n))
        }
        Probe::Sphere(r) => ball(p, d, max, r, s),
        Probe::Box(a) => match *s {
            StaticShape::Sphere { center, radius } => {
                let (t, _, n) = ball(
                    center,
                    -d,
                    max,
                    radius,
                    &StaticShape::Box {
                        center: p,
                        half: a,
                        yaw: 0.,
                    },
                )?;
                Some((t, center + n * radius, -n))
            }
            StaticShape::Box { center, half, yaw } => {
                boxes(p, d, max, a, center, half, Quat::from_rotation_y(yaw))
            }
            StaticShape::OrientedBox {
                center,
                half,
                rotation,
            } => boxes(p, d, max, a, center, half, rotation),
            _ => None,
        },
    }
}

// Conservative advancement against a convex target. An oversized contact sphere
// exposes the signed distance to its nearest feature, including rounded edges.
fn ball(p: Vec3, d: Vec3, max: f32, r: f32, s: &StaticShape) -> Option<Impact> {
    let mut t = 0.;
    let bounds = s.bounds();
    for _ in 0..40 {
        let x = p + d * t;
        let radius = (x - bounds.center()).length() + bounds.half().length() + 1.;
        let c = contact(Shape::Sphere { radius }, x, s)?;
        let gap = radius - c.depth - r;
        if gap <= 1e-5 {
            return Some((t, x - c.normal * (r + gap), c.normal));
        }
        let approach = -d.dot(c.normal);
        if approach <= 0. || t >= max {
            return None;
        }
        t = (t + gap / approach).min(max);
    }
    None
}

// Continuous SAT. Keep the entering face or the shallowest axis at rest.
fn boxes(p: Vec3, d: Vec3, max: f32, a: Vec3, q: Vec3, b: Vec3, rot: Quat) -> Option<Impact> {
    let u = [Vec3::X, Vec3::Y, Vec3::Z];
    let v = u.map(|x| rot * x);
    let mut enter = 0.;
    let mut leave = max;
    let mut depth = f32::INFINITY;
    let mut normal = Vec3::ZERO;
    for axis in u
        .into_iter()
        .chain(v)
        .chain(u.into_iter().flat_map(|x| v.map(|y| x.cross(y))))
    {
        if axis.length_squared() < 1e-12 {
            continue;
        }
        let n = axis.normalize();
        let radius = a.dot(n.abs()) + b.dot((rot.conjugate() * n).abs());
        let delta = (p - q).dot(n);
        let speed = d.dot(n);
        let margin = radius - delta.abs();
        if enter == 0. && margin < depth {
            depth = margin;
            normal = if delta < 0. { -n } else { n };
        }
        if speed.abs() < 1e-9 {
            if margin < 0. {
                return None;
            }
            continue;
        }
        let t0 = (-radius - delta) / speed;
        let t1 = (radius - delta) / speed;
        if t0.min(t1) > enter {
            enter = t0.min(t1);
            normal = -n * speed.signum();
        }
        leave = leave.min(t0.max(t1));
        if enter > leave {
            return None;
        }
    }
    // At first contact the intersection is a point, edge or face. Clip edges
    // both ways and average the surviving vertices, also for glancing blows.
    let x = p
        + d * enter
        + if enter == 0. {
            normal * depth.max(0.)
        } else {
            Vec3::ZERO
        };
    let mut sum = Vec3::ZERO;
    let mut count = 0;
    for (from, axes, h, to, inv, k) in [
        (x, u, a, q, rot.conjugate(), b),
        (q, v, b, x, Quat::IDENTITY, a),
    ] {
        for i in 0..3 {
            let j = (i + 1) % 3;
            let l = (i + 2) % 3;
            for y in [-h[j], h[j]] {
                for z in [-h[l], h[l]] {
                    let mid = from + axes[j] * y + axes[l] * z;
                    for sign in [-1., 1.] {
                        let dir = axes[i] * sign;
                        let start = mid - dir * h[i];
                        if let Some(t) =
                            ray_local_box(inv * (start - to), inv * dir, k + Vec3::splat(1e-5))
                            && t <= 2. * h[i] + 1e-5
                        {
                            sum += start + dir * t;
                            count += 1;
                        }
                    }
                }
            }
        }
    }
    let point = if count > 0 {
        sum / count as f32
    } else {
        q + rot * (rot.conjugate() * (x - q)).clamp(-b, b)
    };
    Some((enter, point, normal))
}
