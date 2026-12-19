//! Translational continuous SAT for two boxes with fixed orientations.
use super::{Collider, Shape, StaticColliders, StaticShape};
use glam::{Quat, Vec3};

impl StaticColliders {
    pub(crate) fn sweep_box(&self, collider: &Collider, p: Vec3, travel: Vec3) -> Option<f32> {
        let (a, qa) = match collider.shape {
            Shape::Aabb { half } => (half, Quat::IDENTITY),
            Shape::Obb { half, rotation } => (half, rotation),
            _ => return None,
        };
        let axes = [Vec3::X, Vec3::Y, Vec3::Z];
        let u = axes.map(|x| qa * x);
        let mut best = 1.;
        'obstacle: for item in &self.items {
            if collider.planar && collider.span.is_some_and(|s| !s.blocks(p, &item.bounds)) {
                continue;
            }
            let (q, b, qb) = match item.shape {
                StaticShape::Box { center, half, yaw } => {
                    (center, half, Quat::from_rotation_y(yaw))
                }
                StaticShape::OrientedBox {
                    center,
                    half,
                    rotation,
                } => (center, half, rotation),
                _ => continue,
            };
            let v = axes.map(|x| qb * x);
            let mut enter = f32::NEG_INFINITY;
            let mut leave = 1_f32;
            for n in u
                .into_iter()
                .chain(v)
                .chain(u.into_iter().flat_map(|x| v.map(|y| x.cross(y))))
            {
                if n.length_squared() < 1e-12 {
                    continue;
                }
                let r = a.dot((qa.conjugate() * n).abs()) + b.dot((qb.conjugate() * n).abs());
                let d = (p - q).dot(n);
                let speed = travel.dot(n);
                if speed.abs() < 1e-9 {
                    if d.abs() >= r {
                        continue 'obstacle;
                    }
                    continue;
                }
                let t0 = (-r - d) / speed;
                let t1 = (r - d) / speed;
                enter = enter.max(t0.min(t1));
                leave = leave.min(t0.max(t1));
                if enter >= leave || enter >= best {
                    continue 'obstacle;
                }
            }
            // Let the discrete solver handle initial overlaps. Advance a
            // fraction inside the contact interval so it sees a positive depth.
            if enter >= 0. {
                best = enter
                    + ((leave - enter) * 0.25)
                        .min((a.min_element() * 0.001).min(0.0005) / travel.length());
            }
        }
        (best < 1.).then_some(best)
    }
}
