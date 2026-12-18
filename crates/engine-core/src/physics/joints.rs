//! Sequential impulses between two local anchors. Rows are rebuilt once per
//! fixed tick, then solved alongside the contact rows in insertion order.
use crate::{Entity, EntityId, Shape, World, hash::Fnv1a};
#[cfg(test)]
mod tests;
use glam::{Mat3, Quat, Vec3};

#[derive(Clone, Copy, Debug)]
pub enum JointKind {
    Fixed,
    /// Axis in A's local frame. Angles in radians relative to the initial pose.
    Hinge {
        axis: Vec3,
        min: f32,
        max: f32,
    },
    /// Stiffness in N/m and damping in N s/m.
    Spring {
        rest: f32,
        stiffness: f32,
        damping: f32,
    },
    Distance {
        length: f32,
    },
    Rope {
        max: f32,
    },
}

#[derive(Clone, Copy, Debug)]
pub struct Joint {
    pub a: EntityId,
    pub b: EntityId,
    /// Metres from each centre of mass, in local axes.
    pub local_a: Vec3,
    pub local_b: Vec3,
    pub kind: JointKind,
    /// Resultant linear reaction in N. Zero means unbreakable.
    pub break_force: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct JointState {
    pub id: u32,
    pub joint: Joint,
    pub from: Vec3,
    pub to: Vec3,
    pub axis: Vec3,
    pub angle: f32,
    pub force: Vec3,
    pub broken: bool,
}

impl JointKind {
    pub fn packet(self) -> [f32; 6] {
        match self {
            Self::Fixed => [0.; 6],
            Self::Hinge { axis, min, max } => [1., axis.x, axis.y, axis.z, min, max],
            Self::Spring {
                rest,
                stiffness,
                damping,
            } => [2., rest, stiffness, damping, 0., 0.],
            Self::Distance { length } => [3., length, 0., 0., 0., 0.],
            Self::Rope { max } => [4., max, 0., 0., 0., 0.],
        }
    }
    fn valid(self) -> bool {
        self.packet().iter().all(|v| v.is_finite())
            && match self {
                Self::Fixed => true,
                Self::Hinge { axis, min, max } => {
                    axis.is_normalized()
                        && min <= max
                        && min >= -std::f32::consts::PI
                        && max <= std::f32::consts::PI
                }
                Self::Spring {
                    rest,
                    stiffness,
                    damping,
                } => {
                    rest >= 0.
                        && stiffness > 0.
                        && damping >= 0.
                        && (stiffness + damping).is_finite()
                }
                Self::Distance { length } => length > 0.,
                Self::Rope { max } => max > 0.,
            }
    }
}

fn eligible(e: &Entity) -> bool {
    e.character.is_none()
        && e.vehicle.is_none()
        && e.player.is_none()
        && e.body.is_some_and(|b| b.is_valid() && !b.trigger)
        && e.collider.is_some_and(|c| !c.planar)
}

fn inertia(e: &Entity, inv: f32) -> Mat3 {
    if inv == 0. {
        return Mat3::ZERO;
    }
    let q = Mat3::from_quat(e.transform.rotation);
    let local = if let Some(c) = &e.compound {
        c.inverse
    } else {
        match e.collider.unwrap().shape {
            Shape::Sphere { radius } => Mat3::IDENTITY * (2.5 / (radius * radius)),
            Shape::Aabb { half } | Shape::Obb { half, .. } => {
                let d = half * half;
                Mat3::from_diagonal(3. / Vec3::new(d.y + d.z, d.x + d.z, d.x + d.y))
            }
        }
    };
    q * local * q.transpose() * inv
}

#[derive(Debug, Clone, Copy, Default)]
struct Row {
    n: Vec3,
    arm: [Vec3; 2],
    gain: [Vec3; 2],
    mass: f32,
    bias: f32,
    softness: f32,
    unilateral: bool,
    impulse: f32,
}

#[derive(Debug, Clone)]
struct Link {
    state: JointState,
    relative: Quat,
    slots: [usize; 2],
    inv: [f32; 2],
    rows: [Row; 6],
    count: usize,
    dt: f32,
}

impl Link {
    fn prepare(&mut self, entities: &[Entity], dt: f32, gravity: Vec3) {
        self.dt = dt;
        let [a, b] = self.slots.map(|i| &entities[i]);
        let j = self.state.joint;
        let qa = a.transform.rotation;
        let qb = b.transform.rotation;
        let ra = qa * j.local_a;
        let rb = qb * j.local_b;
        self.state.from = a.transform.position + ra;
        self.state.to = b.transform.position + rb;
        if self.state.broken {
            return;
        }
        self.state.force = Vec3::ZERO;
        self.inv = [a, b].map(|e| e.body.unwrap().inv_mass());
        // A weld locks rotation, so the common anchor may be shifted without
        // changing its degrees of freedom. Solve at the movable body's centre
        // when the other is fixed to avoid a long ill-conditioned lever.
        let (ra, rb) = if matches!(j.kind, JointKind::Fixed) && self.inv[0] == 0. {
            (ra - qa * self.relative * j.local_b, Vec3::ZERO)
        } else if matches!(j.kind, JointKind::Fixed) && self.inv[1] == 0. {
            (Vec3::ZERO, rb - qb * self.relative.conjugate() * j.local_a)
        } else {
            (ra, rb)
        };
        let delta = (b.transform.position + rb) - (a.transform.position + ra);
        let tensor = [inertia(a, self.inv[0]), inertia(b, self.inv[1])];
        self.count = 0;
        // Positions are already integrated. Predict next tick's free fall
        // so fixed anchors do not sag and a hanging spring settles at m*g/k.
        let scale = |e: &Entity| {
            e.body
                .filter(|b| b.inv_mass() > 0.)
                .map_or(0., |b| b.gravity_scale)
        };
        let anchored_weld = matches!(j.kind, JointKind::Fixed) && self.inv.contains(&0.);
        let free = if anchored_weld {
            Vec3::ZERO
        } else {
            gravity * (scale(b) - scale(a)) * dt
        };
        // J v + bias + softness * accumulated impulse = 0.
        let mut row = |n: Vec3, angular: Vec3, bias: f32, softness: f32, unilateral: bool| {
            let arm = [-ra.cross(n) - angular, rb.cross(n) + angular];
            let gain = [tensor[0] * arm[0], tensor[1] * arm[1]];
            let k = (self.inv[0] + self.inv[1]) * n.length_squared()
                + arm[0].dot(gain[0])
                + arm[1].dot(gain[1])
                + softness;
            if k > 0. && k.is_finite() && bias.is_finite() {
                self.rows[self.count] = Row {
                    n,
                    arm,
                    gain,
                    mass: k.recip(),
                    bias: bias + n.dot(free),
                    softness,
                    unilateral,
                    impulse: 0.,
                };
                self.count += 1;
            }
        };
        let bias = if anchored_weld { 0. } else { 0.28 / dt };
        let n = delta.try_normalize().unwrap_or(Vec3::X);
        let len = delta.length();
        match j.kind {
            JointKind::Rope { max } => {
                // Allow free motion until the slack is consumed. Negative impulse pulls.
                let gap = len - max;
                row(
                    n,
                    Vec3::ZERO,
                    gap * if gap < 0. { 1. / dt } else { bias },
                    0.,
                    true,
                );
            }
            JointKind::Distance { length } => row(n, Vec3::ZERO, (len - length) * bias, 0., false),
            JointKind::Spring {
                rest,
                stiffness,
                damping,
            } => {
                let gamma = 1. / (dt * (damping + dt * stiffness));
                row(
                    n,
                    Vec3::ZERO,
                    (len - rest) * dt * stiffness * gamma,
                    gamma,
                    false,
                );
            }
            JointKind::Fixed | JointKind::Hinge { .. } => {
                let error = qb * (qa * self.relative).conjugate();
                let error = if error.w < 0. { -error } else { error };
                for axis in [Vec3::X, Vec3::Y, Vec3::Z] {
                    row(axis, Vec3::ZERO, delta.dot(axis) * bias, 0., false);
                }
                if let JointKind::Hinge { axis, min, max } = j.kind {
                    let z = qa * axis;
                    self.state.axis = z;
                    let angle = 2. * error.xyz().dot(z).atan2(error.w);
                    self.state.angle = angle;
                    let swing = (error * Quat::from_axis_angle(z, -angle)).to_scaled_axis();
                    let x = z.any_orthonormal_vector();
                    for t in [x, z.cross(x)] {
                        row(Vec3::ZERO, t, swing.dot(t) * bias, 0., false);
                    }
                    if min == max {
                        row(Vec3::ZERO, z, (angle - min) * bias, 0., false);
                    } else if angle < max && angle > min {
                        let speed = (b.velocity.angular - a.velocity.angular).dot(z);
                        if angle + speed * dt > max {
                            row(Vec3::ZERO, z, (angle - max) / dt, 0., true);
                        } else if angle + speed * dt < min {
                            row(Vec3::ZERO, -z, (min - angle) / dt, 0., true);
                        }
                    } else if angle >= max {
                        row(Vec3::ZERO, z, (angle - max) * bias, 0., true);
                    } else if angle <= min {
                        row(Vec3::ZERO, -z, (min - angle) * bias, 0., true);
                    }
                } else {
                    let angle = error.to_scaled_axis();
                    for t in [Vec3::X, Vec3::Y, Vec3::Z] {
                        row(Vec3::ZERO, t, angle.dot(t) * bias, 0., false);
                    }
                }
            }
        }
    }

    // An immovable weld has a unique pose. Project only after the load test
    // so a broken link never teleports its released body.
    fn finish(&mut self, entities: &mut [Entity]) {
        let [a, b] = self.slots;
        let j = self.state.joint;
        if !self.state.broken && matches!(j.kind, JointKind::Fixed) && self.inv.contains(&0.) {
            let (base, i, relative, local, offset) = if self.inv[0] == 0. {
                (a, b, self.relative, j.local_a, j.local_b)
            } else {
                (b, a, self.relative.conjugate(), j.local_b, j.local_a)
            };
            let t = entities[base].transform;
            let rotation = (t.rotation * relative).normalize();
            let e = &mut entities[i];
            e.transform.position = t.position + t.rotation * local - rotation * offset;
            e.transform.rotation = rotation;
            if let Some(c) = &mut e.collider
                && let Shape::Obb { rotation: q, .. } = &mut c.shape
            {
                *q = rotation;
            }
        }
        let ta = entities[a].transform;
        let tb = entities[b].transform;
        self.state.from = ta.position + ta.rotation * j.local_a;
        self.state.to = tb.position + tb.rotation * j.local_b;
    }

    fn solve(&mut self, entities: &mut [Entity]) {
        if self.state.broken {
            return;
        }
        let [a, b] = self.slots;
        let apply = |entities: &mut [Entity], r: &Row, impulse: f32| {
            for (k, i, sign) in [(0, a, -1.), (1, b, 1.)] {
                if self.inv[k] == 0. {
                    continue;
                }
                let v = &mut entities[i].velocity;
                v.linear += r.n * (sign * self.inv[k] * impulse);
                v.angular += r.gain[k] * impulse;
            }
        };
        let mut sum = Vec3::ZERO;
        for r in &mut self.rows[..self.count] {
            let va = entities[a].velocity;
            let vb = entities[b].velocity;
            let speed = r.n.dot(vb.linear - va.linear)
                + r.arm[0].dot(va.angular)
                + r.arm[1].dot(vb.angular);
            let old = r.impulse;
            let next = old - (speed + r.bias + r.softness * old) * r.mass;
            r.impulse = if r.unilateral { next.min(0.) } else { next };
            apply(entities, r, r.impulse - old);
            sum += r.n * r.impulse;
        }
        self.state.force = sum / self.dt;
        let limit = self.state.joint.break_force;
        if limit > 0. && self.state.force.length() > limit {
            self.state.broken = true;
            // Undo only this link's contribution, including earlier iterations.
            for r in &self.rows[..self.count] {
                apply(entities, r, -r.impulse);
            }
        }
    }
}

#[derive(Default, Debug, Clone)]
pub(crate) struct Joints {
    links: Vec<Link>,
    next: u32,
}

impl Joints {
    pub fn add(&mut self, world: &World, j: Joint) -> Option<u32> {
        let a = world.get(j.a)?;
        let b = world.get(j.b)?;
        if j.a == j.b
            || !eligible(a)
            || !eligible(b)
            || !j.kind.valid()
            || !j.local_a.is_finite()
            || !j.local_b.is_finite()
            || !j.break_force.is_finite()
            || j.break_force < 0.
            || a.body?.inv_mass() + b.body?.inv_mass() == 0.
        {
            return None;
        }
        self.next = self.next.checked_add(1)?;
        let state = JointState {
            id: self.next,
            joint: j,
            from: a.transform.position + a.transform.rotation * j.local_a,
            to: b.transform.position + b.transform.rotation * j.local_b,
            axis: if let JointKind::Hinge { axis, .. } = j.kind {
                a.transform.rotation * axis
            } else {
                Vec3::ZERO
            },
            angle: 0.,
            force: Vec3::ZERO,
            broken: false,
        };
        self.links.push(Link {
            state,
            relative: a.transform.rotation.conjugate() * b.transform.rotation,
            slots: [0; 2],
            inv: [0.; 2],
            rows: [Row::default(); 6],
            count: 0,
            dt: 0.,
        });
        Some(self.next)
    }
    pub fn remove(&mut self, id: u32) -> bool {
        let n = self.links.len();
        self.links.retain(|l| l.state.id != id);
        self.links.len() != n
    }
    pub fn prune(&mut self, w: &World) {
        self.links.retain(|l| {
            let j = l.state.joint;
            let (Some(a), Some(b)) = (w.get(j.a), w.get(j.b)) else {
                return false;
            };
            eligible(a)
                && eligible(b)
                && [a, b]
                    .iter()
                    .any(|e| e.body.is_some_and(|body| body.inv_mass() > 0.))
        });
    }
    pub fn bind(&mut self, w: &mut World) {
        self.prune(w);
        for l in &mut self.links {
            let j = l.state.joint;
            l.slots = [j.a, j.b].map(|id| w.slot(id).unwrap());
            if !l.state.broken {
                for i in l.slots {
                    w.as_mut_slice()[i].idle = 0;
                }
            }
        }
    }
    pub fn prepare(&mut self, entities: &[Entity], dt: f32, gravity: Vec3) {
        for l in &mut self.links {
            l.prepare(entities, dt, gravity);
        }
    }
    pub fn solve(&mut self, entities: &mut [Entity]) {
        for l in &mut self.links {
            l.solve(entities);
        }
    }
    pub fn finish(&mut self, entities: &mut [Entity]) {
        for l in &mut self.links {
            l.finish(entities);
        }
    }
    pub fn states(&self) -> impl ExactSizeIterator<Item = &JointState> {
        self.links.iter().map(|l| &l.state)
    }
    pub fn hash_into(&self, h: &mut Fnv1a) {
        if self.next == 0 {
            return;
        }
        h.write_u64(0x4a4f494e54000000 + self.next as u64);
        for l in &self.links {
            let s = l.state;
            let j = s.joint;
            h.write_u64(s.id.into());
            h.write_u64((j.a.to_bits() as u64) << 32 | j.b.to_bits() as u64);
            h.write_f32s(&j.local_a.to_array());
            h.write_f32s(&j.local_b.to_array());
            h.write_f32s(&j.kind.packet());
            h.write_f32s(&[j.break_force]);
            h.write_f32s(&l.relative.to_array());
            h.write_u64(s.broken as u64);
        }
    }
}
