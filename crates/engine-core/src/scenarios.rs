//! Reusable, seeded scene setups. Used by the bridge, benchmarks and tests,
//! so every frontend builds bit-identical worlds from the same seed.

use glam::Vec3;

use crate::components::Transform;
use crate::engine::Engine;
use crate::entity::EntityId;
use crate::rng::Rng;

/// Spawns `count` cubes with random size, position, velocity and spin
/// inside `[-half_extent, half_extent]²`. Returns the spawned ids in order.
pub fn spawn_swarm(engine: &mut Engine, count: u32, seed: u64, half_extent: f32) -> Vec<EntityId> {
    let mut rng = Rng::new(seed);
    let range = (half_extent - 1.0).max(0.0);
    (0..count)
        .map(|_| {
            let size = rng.range(0.3, 1.0);
            let position = Vec3::new(
                rng.range(-range, range),
                size * 0.5,
                rng.range(-range, range),
            );
            let id = engine.spawn(Transform::from_position(position).with_scale(Vec3::splat(size)));
            let angle = rng.range(0.0, std::f32::consts::TAU);
            let speed = rng.range(1.5, 5.0);
            let entity = engine.world_mut().get_mut(id).expect("just spawned");
            entity.velocity.linear = Vec3::new(angle.cos() * speed, 0.0, angle.sin() * speed);
            entity.velocity.angular = Vec3::new(0.0, rng.range(-3.0, 3.0), 0.0);
            id
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::EngineConfig;

    fn run(seed: u64) -> u64 {
        let mut engine = Engine::new(EngineConfig {
            arena_half_extent: Some(20.0),
            ..EngineConfig::default()
        });
        spawn_swarm(&mut engine, 500, seed, 20.0);
        for _ in 0..300 {
            engine.step();
        }
        engine.state_hash()
    }

    #[test]
    fn same_seed_reproduces_state() {
        assert_eq!(run(9), run(9));
        assert_ne!(run(9), run(10));
    }

    #[test]
    fn swarm_stays_in_arena() {
        let mut engine = Engine::new(EngineConfig {
            arena_half_extent: Some(5.0),
            ..EngineConfig::default()
        });
        spawn_swarm(&mut engine, 200, 1, 5.0);
        for _ in 0..600 {
            engine.step();
        }
        assert!(engine.world().iter().all(|e| {
            let p = e.transform.position;
            p.x.abs() <= 5.0 && p.z.abs() <= 5.0
        }));
    }
}
