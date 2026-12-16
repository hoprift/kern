//! Native physics benchmark: n spheres (r 0.5) falling into a walled pit,
//! the same scene as the Rapier comparison in docs/physics.md.
//! `cargo run --release -p engine-core --example physics_bench`
use engine_core::glam::Vec3;
use engine_core::{Body, Collider, Engine, EngineConfig, StaticShape, Transform};
use std::time::Instant;

fn pit(n: usize) -> Engine {
    let mut e = Engine::new(EngineConfig::default());
    e.add_static(StaticShape::Box {
        center: Vec3::new(0.0, -0.5, 0.0),
        half: Vec3::new(60.0, 0.5, 60.0),
        yaw: 0.0,
    });
    for (x, z, hx, hz) in [
        (0.0, 60.0, 60.0, 1.0),
        (0.0, -60.0, 60.0, 1.0),
        (60.0, 0.0, 1.0, 60.0),
        (-60.0, 0.0, 1.0, 60.0),
    ] {
        e.add_static(StaticShape::Box {
            center: Vec3::new(x, 3.0, z),
            half: Vec3::new(hx, 3.0, hz),
            yaw: 0.0,
        });
    }
    let side = (n as f32).sqrt().ceil() as usize;
    for i in 0..n {
        let (gx, gz) = ((i % side) as f32, (i / side) as f32);
        let p = Vec3::new(
            gx * 2.2 - side as f32 * 1.1,
            1.0 + (i % 7) as f32 * 0.6,
            gz * 2.2 - side as f32 * 1.1,
        );
        let id = e.spawn(Transform::from_position(p));
        let ent = e.world_mut().get_mut(id).unwrap();
        ent.velocity.linear = Vec3::new(
            ((i * 37) % 11) as f32 - 5.0,
            0.0,
            ((i * 53) % 13) as f32 - 6.0,
        );
        ent.collider = Some(Collider::sphere(0.5));
        ent.body = Some(Body {
            friction: 0.6,
            ..Body::dynamic(1.0)
        });
    }
    e
}

fn main() {
    for n in [10usize, 100, 1000] {
        let mut e = pit(n);
        for _ in 0..60 {
            e.step();
        }
        let mut samples = Vec::with_capacity(300);
        for _ in 0..300 {
            let t = Instant::now();
            e.step();
            samples.push(t.elapsed().as_secs_f64() * 1000.0);
        }
        samples.sort_by(f64::total_cmp);
        let q = |f: f64| samples[((samples.len() as f64 * f) as usize).min(samples.len() - 1)];
        println!(
            "own n={n} median={:.4}ms p95={:.4}ms p99={:.4}ms hash={:016x}",
            q(0.5),
            q(0.95),
            q(0.99),
            e.state_hash()
        );
    }
}
