use crate::{
    Engine,
    collision::{
        Aabb, Shape, StaticShape,
        queries::{Hit, Probe, Query, cast},
    },
};
use glam::Vec3;
impl Engine {
    /// Nearest part per object. Static geometry and unlayered entities use bit 0.
    pub fn query(&self, q: Query, out: &mut Vec<Hit>) {
        out.clear();
        let half = match q.probe {
            Probe::Ray => Vec3::ZERO,
            Probe::Sphere(r) if r.is_finite() && r > 0. => Vec3::splat(r),
            Probe::Box(h) if h.is_finite() && h.min_element() > 0. => h,
            _ => return,
        };
        if !q.origin.is_finite()
            || !q.range.is_finite()
            || q.range < 0.
            || !q.direction.is_finite()
            || q.layers == 0
        {
            return;
        }
        let dir = if q.range == 0. {
            Vec3::X
        } else if let Some(d) = q.direction.try_normalize() {
            d
        } else {
            return;
        };
        let end = q.origin + dir * q.range;
        if !end.is_finite() {
            return;
        }
        let area = Aabb {
            min: q.origin.min(end) - half,
            max: q.origin.max(end) + half,
        };
        let cast = |s: &StaticShape| cast(q.origin, dir, q.range, q.probe, s);
        if q.layers & 1 != 0 {
            self.statics().query_hits(q, dir, area, out);
        }
        for e in self.world().iter() {
            let Some(c) = e.collider else { continue };
            let id = e.id().to_bits();
            let trigger = e.body.is_some_and(|b| b.trigger);
            if id == q.exclude_entity
                || (trigger && !q.triggers)
                || e.body.map_or(1, |b| b.layer) & q.layers == 0
            {
                continue;
            }
            let mut best: Option<Hit> = None;
            for (part, (child, offset)) in e.parts(c).enumerate() {
                let center = e.transform.position + offset;
                if !child.bounds(center).intersects(&area) {
                    continue;
                }
                let target = match child.shape {
                    Shape::Aabb { half } => StaticShape::Box {
                        center,
                        half,
                        yaw: 0.,
                    },
                    Shape::Obb { half, rotation } => StaticShape::OrientedBox {
                        center,
                        half,
                        rotation,
                    },
                    Shape::Sphere { radius } => StaticShape::Sphere { center, radius },
                };
                if let Some((distance, point, normal)) = cast(&target)
                    && best.is_none_or(|b| distance < b.distance)
                {
                    best = Some(Hit {
                        id,
                        entity: true,
                        trigger,
                        part,
                        distance,
                        point,
                        normal,
                    });
                }
            }
            out.extend(best);
        }
        out.sort_unstable_by(|a, b| {
            a.distance
                .total_cmp(&b.distance)
                .then((a.entity, a.id).cmp(&(b.entity, b.id)))
        });
        // A static obstacle can occupy multiple grid cells.
        out.dedup_by_key(|h| (h.entity, h.id));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Body, Transform, entity::compound::BoxPart};
    #[test]
    fn compound_gap_and_nearest_child() {
        let mut e = Engine::new(Default::default());
        let id = e.spawn(Transform::from_position(Vec3::ZERO));
        let body = e.world_mut().get_mut(id).unwrap();
        body.body = Some(Body::dynamic(1.));
        body.fit_boxes(&[-2., 2.].map(|x| BoxPart {
            center: x * Vec3::X,
            half: Vec3::splat(0.5),
            weight: 1.,
        }))
        .unwrap();
        let mut hits = Vec::new();
        let mut q = Query {
            origin: Vec3::Z * 5.,
            direction: Vec3::NEG_Z,
            probe: Probe::Sphere(0.25),
            range: 10.,
            layers: 1,
            triggers: false,
            exclude_entity: 0,
        };
        e.query(q, &mut hits);
        assert!(hits.is_empty());
        q.origin = Vec3::X * 5.;
        q.direction = Vec3::NEG_X;
        e.query(q, &mut hits);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].part, 1);
        assert_eq!(hits[0].id, id.to_bits());
        assert!((hits[0].distance - 2.25).abs() < 1e-5);
    }
}
