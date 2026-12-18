//! Four vertical spring-dampers. Forces are divided by chassis mass.
use crate::{collision::StaticColliders, surface::Ground};
use glam::{Vec2, Vec3};

pub const HALF_TRACK: f32 = 0.95;
const DROOP: f32 = 0.20;
const G: f32 = 9.81;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Wheel {
    pub travel: f32,
    /// Fraction of static vehicle weight, not a normalized distribution.
    pub load: f32,
    pub grip: f32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Suspension {
    // Positive pitch raises the nose, positive roll raises local +X.
    pub tilt: Vec2,
    pub rate: Vec2,
    pub acceleration: Vec2,
    pub wheels: [Wheel; 4],
}

impl Suspension {
    pub fn packet(&self) -> [f32; 18] {
        let mut out = [0.; 18];
        out[..6].copy_from_slice(&[
            self.tilt.x,
            self.tilt.y,
            self.rate.x,
            self.rate.y,
            self.acceleration.x,
            self.acceleration.y,
        ]);
        for (row, w) in out[6..].as_chunks_mut::<3>().0.iter_mut().zip(self.wheels) {
            row.copy_from_slice(&[w.travel, w.load, w.grip]);
        }
        out
    }

    pub fn steering(&self) -> (f32, f32) {
        let forces = self.wheels.map(|w| w.load * w.grip);
        let left = forces[0] + forces[2];
        let right = forces[1] + forces[3];
        let split =
            (self.wheels[0].grip + self.wheels[2].grip - self.wheels[1].grip - self.wheels[3].grip)
                * 0.5;
        ((left + right).min(1.), split * (left + right).min(1.))
    }
}

pub(crate) struct WheelGeometry {
    pub heading: Vec2,
    pub wheelbase: f32,
    pub rolling_resistance: f32,
}

pub(crate) fn update(
    s: &mut Suspension,
    geometry: WheelGeometry,
    pos: &mut Vec3,
    vertical: &mut f32,
    world: &StaticColliders,
    ground: Option<&Ground>,
    dt: f32,
) -> [f32; 2] {
    let half = (geometry.wheelbase * 0.5).clamp(0.25, 4.);
    let arms = [
        Vec2::new(half, HALF_TRACK),
        Vec2::new(half, -HALF_TRACK),
        Vec2::new(-half, HALF_TRACK),
        Vec2::new(-half, -HALF_TRACK),
    ];
    let contacts = arms.map(|arm| {
        let offset = geometry.heading * arm.x - geometry.heading.perp() * arm.y;
        let mut p = *pos + Vec3::new(offset.x, arm.dot(s.tilt) - 0.5, offset.y);
        let support = world.support(p, 0.65);
        let y = if let Some((point, _, _)) = support {
            point.y
        } else if let Some(t) = world.terrain() {
            if !t.inside(p.x, p.z) || t.is_hole(p.x, p.z) {
                return None;
            }
            t.height_at(p.x, p.z)
        } else {
            0.
        };
        p.y = y;
        let [mu, rolling] = ground.map_or([-1.; 2], |g| g.contact(world, p));
        Some((
            y,
            if mu < 0. {
                support.map_or(1., |(_, _, f)| f)
            } else {
                mu
            },
            if rolling < 0. {
                geometry.rolling_resistance / G
            } else {
                rolling
            },
        ))
    });
    let count = (dt * 120.).ceil().max(1.) as usize;
    let h = dt / count as f32;
    let mut y = pos.y;
    let mut coeff = [0.; 2];
    for _ in 0..count {
        let mut moment = Vec2::ZERO;
        let mut bottom = f32::NEG_INFINITY;
        let mut load = 0.;
        coeff = [0.; 2];
        for ((wheel, arm), contact) in s.wheels.iter_mut().zip(arms).zip(contacts) {
            *wheel = Wheel {
                travel: -DROOP,
                ..Wheel::default()
            };
            let Some((floor, mu, rolling)) = contact else {
                continue;
            };
            let compression = floor + 0.5 - y - arm.dot(s.tilt);
            bottom = bottom.max(floor + 0.28 - arm.dot(s.tilt));
            if compression < -DROOP {
                continue;
            }
            let rate = *vertical + arm.dot(s.rate);
            let force = (G * 0.25 + 48. * compression - 4.5 * rate).clamp(0., 4. * G);
            *wheel = Wheel {
                travel: compression.min(0.22),
                load: force / G,
                grip: mu,
            };
            load += wheel.load;
            moment += arm * force;
            coeff[0] += wheel.load * mu;
            coeff[1] += wheel.load * rolling;
        }
        let scale = load.max(1.);
        moment += s.acceleration * (0.52 * load.min(1.));
        coeff = coeff.map(|v| v / scale);
        *vertical = (*vertical + (load - 1.) * G * h).clamp(-40., 40.);
        y += *vertical * h;
        if y < bottom {
            y = bottom;
            *vertical = vertical.max(0.);
        }
        s.rate += (moment / Vec2::new(1.8, 0.95) - s.rate * 1.5) * h;
        s.rate = s.rate.clamp(Vec2::splat(-3.), Vec2::splat(3.));
        s.tilt = (s.tilt + s.rate * h).clamp(Vec2::splat(-0.45), Vec2::splat(0.45));
    }
    // The common integrator adds the final vertical velocity once more.
    pos.y = y - *vertical * dt;
    coeff
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Engine, EngineConfig, InputState};

    #[test]
    fn airborne_then_lands_and_settles() {
        let mut engine = Engine::new(EngineConfig::default());
        let id = engine.spawn_vehicle(Vec3::Y * 3., 0., Default::default());
        let initial = engine.state_hash();
        engine
            .world_mut()
            .get_mut(id)
            .unwrap()
            .vehicle
            .as_mut()
            .unwrap()
            .suspension = Some(Default::default());
        assert_ne!(initial, engine.state_hash());
        engine.set_input(InputState::new(Vec2::Y));
        engine.step();
        let e = engine.world().get(id).unwrap();
        assert_eq!(e.velocity.linear.z, 0.);
        assert!(e.velocity.linear.y < 0.);
        engine.set_input(InputState::default());
        let mut peak = 0_f32;
        for _ in 0..300 {
            engine.step();
            let e = engine.world().get(id).unwrap();
            assert!(e.transform.position.y >= 0.279);
            peak = peak.max(e.vehicle.unwrap().suspension.unwrap().wheels[0].load);
        }
        let e = engine.world().get(id).unwrap();
        assert!(peak > 0.5);
        assert!((e.transform.position.y - 0.5).abs() < 0.001);
        assert!(
            e.vehicle
                .unwrap()
                .suspension
                .unwrap()
                .wheels
                .iter()
                .all(|w| (w.load - 0.25).abs() < 0.001)
        );
    }
}
