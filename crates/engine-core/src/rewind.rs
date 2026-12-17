//! Read-only historic ray queries for a server match with immutable scenery.
use crate::{Engine, EntityId, Shape, StaticShape, collision::ray_shape};
use glam::{Quat, Vec3};

#[derive(Clone, Debug)]
pub struct Rewind {
    actors: Vec<EntityId>,
    frames: Vec<(u64, Vec<(Vec3, StaticShape)>)>,
}

impl Rewind {
    pub fn new(engine: &Engine, actors: &[EntityId]) -> Option<Self> {
        if !(2..=4).contains(&actors.len())
            || actors
                .iter()
                .enumerate()
                .any(|(i, id)| actors[..i].contains(id))
        {
            return None;
        }
        let ticks = (0.25 / engine.config().fixed_dt).floor().clamp(1.0, 250.0) as usize;
        let mut history = Self {
            actors: actors.to_vec(),
            frames: (0..=ticks)
                .map(|_| (u64::MAX, Vec::with_capacity(actors.len())))
                .collect(),
        };
        history.capture(engine).then_some(history)
    }

    pub fn capture(&mut self, engine: &Engine) -> bool {
        let tick = engine.tick();
        let slot = tick as usize % self.frames.len();
        let (tag, shapes) = &mut self.frames[slot];
        *tag = u64::MAX;
        shapes.clear();
        for &id in &self.actors {
            let Some(actor) = engine.world().get(id) else {
                return false;
            };
            let p = actor.transform.position;
            if let Some(ch) = actor.character {
                let radius = ch.config.radius;
                let center = p + Vec3::Y * (ch.current_height() * 0.5);
                shapes.push((
                    center,
                    StaticShape::Capsule {
                        center,
                        radius,
                        segment: ch.current_height() * 0.5 - radius,
                        rotation: Quat::IDENTITY,
                    },
                ));
            } else if let Some(Shape::Sphere { radius }) = actor.collider.map(|c| c.shape) {
                shapes.push((p, StaticShape::Sphere { center: p, radius }));
            } else {
                return false;
            }
        }
        *tag = tick;
        true
    }

    /// Signed surface distance for spheres and upright capsules at one tick.
    /// Negative distances indicate overlap. No impulses are applied retrospectively.
    pub fn gap(&self, engine: &Engine, tick: u64, a: usize, b: usize) -> Option<f32> {
        if a == b || engine.tick().checked_sub(tick)? >= self.frames.len() as u64 {
            return None;
        }
        let (tag, shapes) = &self.frames[tick as usize % self.frames.len()];
        if *tag != tick {
            return None;
        }
        let extent = |shape: &StaticShape| match shape {
            StaticShape::Capsule {
                radius, segment, ..
            } => Some((*radius, *segment)),
            StaticShape::Sphere { radius, .. } => Some((*radius, 0.0)),
            _ => None,
        };
        let (pa, sa) = shapes.get(a)?;
        let (pb, sb) = shapes.get(b)?;
        let (ra, ha) = extent(sa)?;
        let (rb, hb) = extent(sb)?;
        let mut delta = *pa - *pb;
        delta.y = (delta.y.abs() - ha - hb).max(0.0);
        Some(delta.length() - (ra + rb))
    }

    /// Origin comes from the historic actor, never from a client position.
    pub fn cast(
        &self,
        engine: &Engine,
        tick: u64,
        seat: usize,
        direction: Vec3,
        range: f32,
    ) -> Option<(usize, f32)> {
        if !range.is_finite()
            || range <= 0.0
            || range > 1000.0
            || engine.tick().checked_sub(tick)? >= self.frames.len() as u64
        {
            return None;
        }
        let (tag, shapes) = &self.frames[tick as usize % self.frames.len()];
        if *tag != tick {
            return None;
        }
        let origin = shapes.get(seat)?.0;
        let dir = direction.try_normalize()?;
        let wall = engine
            .statics()
            .raycast(origin, dir, range)
            .map_or(f32::INFINITY, |hit| hit.distance);
        shapes
            .iter()
            .enumerate()
            .filter(|(i, _)| *i != seat)
            .filter_map(|(i, (_, shape))| ray_shape(origin, dir, shape).map(|d| (i, d)))
            .filter(|&(_, d)| d >= 0.0 && d <= range && d < wall)
            .min_by(|a, b| a.1.total_cmp(&b.1))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{CharacterConfig, EngineConfig};
    #[test]
    fn historic_overlap_is_independent_of_current_separation() {
        let mut e = Engine::new(EngineConfig::default());
        let ids = [0., 0.6].map(|x| {
            e.spawn_character(Vec3::X * x, 0., CharacterConfig::default())
                .unwrap()
        });
        let mut h = Rewind::new(&e, &ids).unwrap();
        e.world_mut().get_mut(ids[1]).unwrap().transform.position = Vec3::Y * 3.;
        e.step();
        assert!(h.capture(&e));
        assert!(h.gap(&e, 0, 0, 1).unwrap() < 0.);
        assert!(h.gap(&e, 1, 1, 0).unwrap() > 1.);
        assert!(h.gap(&e, 1, 0, 0).is_none());
    }
    #[test]
    fn old_target_is_visible_only_in_window_and_not_through_walls() {
        let mut e = Engine::new(EngineConfig::default());
        let ids = [0., 4., 8.].map(|x| {
            e.spawn_character(Vec3::X * x, 0., CharacterConfig::default())
                .unwrap()
        });
        let mut h = Rewind::new(&e, &ids).unwrap();
        e.world_mut().get_mut(ids[1]).unwrap().transform.position.z = 3.;
        e.step();
        assert!(h.capture(&e));
        assert_eq!(h.cast(&e, 0, 0, Vec3::X, 10.).unwrap().0, 1);
        assert_eq!(h.cast(&e, 1, 0, Vec3::X, 10.).unwrap().0, 2);
        for tick in [2, u64::MAX] {
            assert!(h.cast(&e, tick, 0, Vec3::X, 10.).is_none())
        }
        assert!(h.cast(&e, 0, 0, Vec3::ZERO, 10.).is_none());
        assert!(h.cast(&e, 0, 0, Vec3::X, 2.).is_none());
        e.add_static(StaticShape::Box {
            center: Vec3::new(2., 1., 0.),
            half: Vec3::ONE,
            yaw: 0.,
        });
        assert!(h.cast(&e, 0, 0, Vec3::X, 10.).is_none());
        for _ in 0..15 {
            e.step();
            h.capture(&e);
        }
        assert!(h.cast(&e, 0, 1, -Vec3::X, 10.).is_none());
    }
}
