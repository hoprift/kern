//! Dynamic bodies: mass, impulses, friction, restitution, position
//! correction, layers/masks, triggers and collision events between
//! entities. Tangential impulses spin bodies; vehicles
//! keep their own yaw model and simply receive the contact impulses.
//!
//! Per tick (after integration and static collision, see `Engine::step`):
//! 1. Broad phase: sweep and prune on X over AABBs grown by the motion of
//!    this tick (speculative margin), sorted by `(min.x, entity index)`.
//! 2. Narrow phase: `collision::contact` for every candidate pair that
//!    passes the layer/mask filter. Separated pairs that would close their
//!    gap within the next tick become speculative contacts (anti-tunneling
//!    between fast bodies).
//! 3. Sequential impulses (`iterations`, accumulated and clamped) with
//!    restitution above a speed threshold and Coulomb friction.
//! 4. Position correction (Baumgarte split with slop), in pair order.
//!
//! Everything iterates in a fixed order with plain `f32` arithmetic, so the
//! result is reproducible bit for bit (part of the state hash).

use glam::Vec3;

use crate::collision::{Aabb, Contact, Shape, StaticColliders, StaticShape, contact};
use crate::entity::{Entity, EntityId};

pub use crate::components::{Body, BodyKind};
pub use crate::entity::compound::BoxPart;
/// Face, edge or vertex support against a box. Keep only corners on the
/// supporting plane and within the obstacle. A clipped face with no valid
/// corner falls back to one projected anchor in the caller.
fn anchors(
    shape: Shape,
    p: Vec3,
    n: Vec3,
    other: Option<&crate::StaticShape>,
    mut emit: impl FnMut(Vec3),
) {
    let Shape::Obb { half, rotation } = shape else {
        return;
    };
    let (center, h, q) = match other {
        Some(crate::StaticShape::Box { center, half, yaw }) => {
            (*center, *half, glam::Quat::from_rotation_y(*yaw))
        }
        Some(crate::StaticShape::OrientedBox {
            center,
            half,
            rotation,
        }) => (*center, *half, *rotation),
        _ => return,
    };
    let extent = half.dot((rotation.conjugate() * n).abs());
    for x in [-half.x, half.x] {
        for y in [-half.y, half.y] {
            for z in [-half.z, half.z] {
                let d = rotation * Vec3::new(x, y, z);
                if d.dot(n) + extent > 0.0001 {
                    continue;
                }
                let point = p + d;
                if ((q.conjugate() * (point - center)).abs() - h).max_element()
                    <= STATIC_MARGIN + 0.0001
                {
                    emit(point);
                }
            }
        }
    }
}
pub mod joints;
mod rest;

#[derive(Debug, Clone, Copy)]
pub struct ContactSample {
    pub point: Vec3,
    pub impulse: Vec3,
    pub normal: Vec3,
}

/// Restrict the estimated support point to the hit box. In particular a
/// grazing face can overlap the obstacle even though its centre misses it.
pub(crate) fn anchor(shape: Shape, center: Vec3, n: Vec3, other: Option<&StaticShape>) -> Vec3 {
    let p = center + support(shape, -n);
    let (origin, half, q) = match other {
        Some(StaticShape::Box { center, half, yaw }) => {
            (*center, *half, glam::Quat::from_rotation_y(*yaw))
        }
        Some(StaticShape::OrientedBox {
            center,
            half,
            rotation,
        }) => (*center, *half, *rotation),
        _ => return p,
    };
    origin + q * (q.conjugate() * (p - origin)).clamp(-half, half)
}

pub(crate) fn support(shape: Shape, n: Vec3) -> Vec3 {
    fn face(h: Vec3, n: Vec3) -> Vec3 {
        h * n.map(|x| if x.abs() < 1e-5 { 0. } else { x.signum() })
    }
    match shape {
        Shape::Sphere { radius } => n * radius,
        Shape::Aabb { half } => face(half, n),
        Shape::Obb { half, rotation } => rotation * face(half, rotation.conjugate() * n),
    }
}

/// Global solver settings.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PhysicsConfig {
    /// Pair rules for friction and restitution respectively.
    pub combine: [crate::collision::Combine; 2],
    pub gravity: Vec3,
    /// Velocity iterations per tick.
    pub iterations: u32,
    /// Approach speeds below this do not bounce (keeps resting bodies still).
    pub restitution_threshold: f32,
    /// Penetration that is tolerated (m).
    pub slop: f32,
    /// Fraction of the remaining penetration removed per tick.
    pub correction: f32,
    /// Bodies faster than `ccd_fraction * size / dt` are moved in sub-steps
    /// against static colliders (anti-tunneling, max. 16 sub-steps).
    pub ccd_fraction: f32,
}

impl Default for PhysicsConfig {
    fn default() -> Self {
        Self {
            gravity: Vec3::new(0.0, -9.81, 0.0),
            iterations: 8,
            restitution_threshold: 1.0,
            slop: 0.005,
            correction: 0.8,
            ccd_fraction: 0.5,
            combine: Default::default(),
        }
    }
}

impl PhysicsConfig {
    pub(crate) fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        h.write_f32s(&self.gravity.to_array());
        h.write_f32s(&[
            self.restitution_threshold,
            self.slop,
            self.correction,
            self.ccd_fraction,
        ]);
        h.write_u64(u64::from(self.iterations));
        if self.combine != [crate::collision::Combine::Standard; 2] {
            h.write_u64(0x4d415400 + (self.combine[0] as u64) * 4 + self.combine[1] as u64);
        }
    }
}

/// What happened between two bodies this tick.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventKind {
    /// Two solid bodies started touching.
    Begin = 0,
    /// They stopped touching.
    End = 1,
    /// A body entered a trigger.
    TriggerEnter = 2,
    /// A body left a trigger.
    TriggerExit = 3,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CollisionEvent {
    pub kind: EventKind,
    /// Lower entity id of the pair.
    pub a: EntityId,
    pub b: EntityId,
    /// Total normal impulse of this tick (N·s, 0 for end/trigger events).
    pub impulse: f32,
    /// Contact normal from `b` towards `a` (zero for end events).
    pub normal: Vec3,
}

#[derive(Debug, Clone, Copy)]
struct Proxy {
    index: u32,
    bounds: Aabb,
}

/// `ContactPoint::b` of a contact with a static collider or the terrain.
const STATIC: u32 = u32::MAX;
/// Distance within which resting contacts with statics stay in the solver.
const STATIC_MARGIN: f32 = 0.02;
/// Position-correction iterations.
const POSITION_ITERATIONS: u32 = 4;
/// Share of last tick's impulse applied up front (warm starting). Below 1
/// so a contact that disappears does not leave a full kick behind.
const WARM_START: f32 = 1.0;

/// Warm-start key: entity ids of both sides, the contact normal quantized
/// to 1/8 per axis, and the occurrence of that triple in this tick's list
/// (a body on two static shapes with the same normal has two contacts; the
/// static ones of a body are always consecutive and in a fixed order).
type WarmKey = (u32, u32, u32, u32);

#[derive(Debug, Clone, Copy)]
struct ContactPoint {
    point: Vec3,
    /// Prop index, signed yaw lever and angular response for a vehicle hit.
    yaw: Option<(u32, f32, f32)>,
    a: u32,
    /// Entity index or [`STATIC`].
    b: u32,
    normal: Vec3,
    /// Penetration (> 0) or speculative gap (< 0) when the contact was made.
    depth: f32,
    /// Positions when the contact was made (for position correction).
    pa: Vec3,
    pb: Vec3,
    inv_a: f32,
    inv_b: f32,
    friction: f32,
    /// Normal velocity to reach (restitution), computed before solving.
    target: f32,
    normal_impulse: f32,
    tangent_impulse: Vec3,
    // Radius and inverse tangential mass contribution stay constant during solve.
    spin: [(f32, f32); 2],
}

/// Completed stages in execution order. Time is sampled only by the caller.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(usize)]
pub enum Phase {
    Integration,
    Broad,
    Narrow,
    Support,
    Prepare,
    Impulses,
    Correction,
    Events,
}

/// Reusable buffers and the touching pairs of the previous tick.
#[derive(Debug, Default, Clone)]
pub struct PhysicsState {
    pub(crate) joints: joints::Joints,
    pub(crate) samples: Option<Vec<ContactSample>>,
    proxies: Vec<Proxy>,
    pairs: Vec<(u32, u32)>,
    z_blocks: Vec<(f32, f32)>,
    positions: Vec<Vec3>,
    contacts: Vec<ContactPoint>,
    gathered: Vec<(Contact, Option<[f32; 2]>, Vec3)>,
    scratch: Vec<u32>,
    /// Sorted `(a, b, trigger)` pairs (entity ids) touching after the last tick.
    touching: Vec<(u32, u32, bool)>,
    touching_next: Vec<(u32, u32, bool)>,
    events: Vec<CollisionEvent>,
    /// Accumulated impulses of the last tick's resting contacts, sorted by key.
    warm: Vec<(WarmKey, f32, Vec3)>,
    warm_keys: Vec<WarmKey>,
    islands: rest::Islands,
    /// Pair candidates tested in the last tick (diagnostics).
    pub candidates: u32,
}

// Signed angular Jacobian and angular velocity change per unit normal impulse.
fn lever(e: &Entity, point: Vec3, n: Vec3, inv: f32) -> (Vec3, Vec3) {
    let Some(b) = &e.compound else {
        return (Vec3::ZERO, Vec3::ZERO);
    };
    let axis = (point - e.transform.position).cross(n);
    let q = e.transform.rotation;
    (axis, q * (b.inverse * (q.conjugate() * axis)) * inv)
}

impl PhysicsState {
    pub fn events(&self) -> &[CollisionEvent] {
        &self.events
    }

    /// Near-wall contacts may bounce in the solver before geometric overlap.
    /// Ignore quiet support forces using the same velocity threshold as direct hits.
    pub(crate) fn static_impacts(&self) -> impl Iterator<Item = (Vec3, f32)> {
        self.contacts
            .iter()
            .filter(|c| c.b == STATIC && c.normal_impulse * c.inv_a > 1.5)
            .map(|c| (c.pa, c.normal_impulse))
    }

    /// Preserve touching pairs for wake-up without repeating begin events.
    pub(crate) fn dormant_tick(&mut self) {
        self.events.clear();
        self.warm.clear();
        self.candidates = 0;
    }

    pub fn clear(&mut self) {
        if let Some(s) = &mut self.samples {
            s.clear();
        }
        self.touching.clear();
        self.events.clear();
        self.warm.clear();
        self.candidates = 0;
    }

    /// The warm-start cache changes how the next tick resolves, so it is
    /// part of the simulation state.
    pub(crate) fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        h.write_u64(self.warm.len() as u64);
        for &((a, b, n, k), j, t) in &self.warm {
            h.write_u64((u64::from(a) << 32) | u64::from(b));
            h.write_u64((u64::from(n) << 32) | u64::from(k));
            h.write_f32s(&[j, t.x, t.y, t.z]);
        }
    }

    /// Keys of all current contacts, in contact order.
    fn warm_keys(entities: &[Entity], contacts: &[ContactPoint], out: &mut Vec<WarmKey>) {
        let id = |i: u32| {
            if i == STATIC {
                STATIC
            } else {
                entities[i as usize].id().to_bits()
            }
        };
        let q = |x: f32| ((x * 8.0).round() as i32 + 8).clamp(0, 16) as u32;
        out.clear();
        for c in contacts {
            let n = c.normal;
            let base = (id(c.a), id(c.b), q(n.x) | (q(n.y) << 5) | (q(n.z) << 10));
            let occ = out
                .iter()
                .rev()
                .take_while(|k| k.0 == base.0 && k.1 == base.1)
                .filter(|k| k.2 == base.2)
                .count() as u32;
            out.push((base.0, base.1, base.2, occ));
        }
    }

    /// Body–body phase of one tick. `entities` is the world's storage in
    /// its fixed order; only entities with body and collider take part.
    pub(crate) fn step(
        &mut self,
        entities: &mut [Entity],
        statics: &StaticColliders,
        cfg: &PhysicsConfig,
        dt: f32,
        sleep: bool,
        mark: &mut dyn FnMut(Phase),
    ) -> u32 {
        mark(Phase::Integration);
        self.events.clear();
        self.collect(entities, dt);
        self.find_contacts(entities, cfg, dt, mark);
        self.static_contacts(entities, statics, cfg);
        mark(Phase::Support);
        let count = self
            .contacts
            .iter()
            .filter(|c| c.b != STATIC && c.depth > 0.0)
            .count() as u32;
        if sleep {
            self.islands
                .prepare(entities, &mut self.contacts, cfg.gravity);
        }
        self.joints.prepare(entities, dt, cfg.gravity);
        mark(Phase::Prepare);
        self.solve(entities, cfg, sleep);
        mark(Phase::Impulses);
        self.correct_positions(entities, cfg, sleep);
        mark(Phase::Correction);
        if let Some(samples) = &mut self.samples {
            for c in &self.contacts {
                samples.push(ContactSample {
                    point: c.point,
                    normal: c.normal,
                    impulse: c.normal * c.normal_impulse + c.tangent_impulse,
                });
            }
        }
        if sleep {
            self.islands.settle(entities, dt);
        }
        self.joints.finish(entities);
        self.finish_events(entities);
        mark(Phase::Events);
        count
    }

    fn collect(&mut self, entities: &[Entity], dt: f32) {
        self.proxies.clear();
        for (i, e) in entities.iter().enumerate() {
            let (Some(_), Some(c)) = (e.body, e.collider) else {
                continue;
            };
            let p = e.transform.position;
            let mut b = c.bounds(p);
            // Speculative margin: where the body can get to in one tick.
            let reach = e.velocity.linear.abs() * dt;
            b.min -= reach;
            b.max += reach;
            self.proxies.push(Proxy {
                index: i as u32,
                bounds: b,
            });
        }
        // Storage indices break every tie, so an in-place sort preserves order.
        self.proxies.sort_unstable_by(|x, y| {
            x.bounds
                .min
                .x
                .total_cmp(&y.bounds.min.x)
                .then(x.index.cmp(&y.index))
        });
    }

    fn find_contacts(
        &mut self,
        entities: &[Entity],
        cfg: &PhysicsConfig,
        dt: f32,
        mark: &mut dyn FnMut(Phase),
    ) {
        // Bound temporary memory even for many overlapping, filtered bodies.
        const BATCH: usize = 8192;
        self.contacts.clear();
        self.touching_next.clear();
        self.candidates = 0;
        self.pairs.clear();
        const BLOCK: usize = 8;
        let n = self.proxies.len();
        // Adjacent proxies in columns often share a narrow Z interval.
        // Reject disjoint blocks without changing the order of surviving pairs.
        self.z_blocks.clear();
        for block in self.proxies.as_chunks::<BLOCK>().0 {
            let mut min = f32::INFINITY;
            let mut max = f32::NEG_INFINITY;
            for p in block {
                min = min.min(p.bounds.min.z);
                max = max.max(p.bounds.max.z);
            }
            self.z_blocks.push((min, max));
        }
        for i in 0..n {
            let pi = self.proxies[i];
            let mut j = i + 1;
            while j < n {
                let pj = self.proxies[j];
                if pj.bounds.min.x > pi.bounds.max.x {
                    break;
                }
                if j.is_multiple_of(BLOCK) && j + BLOCK <= n {
                    let (lo, hi) = self.z_blocks[j / BLOCK];
                    if lo > pi.bounds.max.z || hi < pi.bounds.min.z {
                        j += BLOCK;
                        continue;
                    }
                }
                j += 1;
                // Sorted minima and the break above already guarantee X overlap.
                if pj.bounds.min.z > pi.bounds.max.z
                    || pj.bounds.max.z < pi.bounds.min.z
                    || pj.bounds.min.y > pi.bounds.max.y
                    || pj.bounds.max.y < pi.bounds.min.y
                {
                    continue;
                }
                // Lower storage index first: order independent of the sort.
                let (ia, ib) = if pi.index < pj.index {
                    (pi.index, pj.index)
                } else {
                    (pj.index, pi.index)
                };
                self.pairs.push((ia, ib));
                if self.pairs.len() == BATCH {
                    mark(Phase::Broad);
                    self.narrow(entities, cfg, dt);
                    mark(Phase::Narrow);
                    self.pairs.clear();
                }
            }
        }
        mark(Phase::Broad);
        self.narrow(entities, cfg, dt);
        mark(Phase::Narrow);
    }

    fn narrow(&mut self, entities: &[Entity], cfg: &PhysicsConfig, dt: f32) {
        for &(ia, ib) in &self.pairs {
            let (ea, eb) = (&entities[ia as usize], &entities[ib as usize]);
            let (Some(ba), Some(bb)) = (ea.body, eb.body) else {
                continue;
            };
            if !ba.collides_with(&bb) {
                continue;
            }
            let (inv_a, inv_b) = (ba.inv_mass(), bb.inv_mass());
            let trigger = ba.trigger || bb.trigger;
            if inv_a == 0.0 && inv_b == 0.0 && !trigger {
                continue; // two immovable bodies
            }
            self.candidates += 1;
            let (ca, cb) = (
                ea.collider.expect("proxy has collider"),
                eb.collider.expect("proxy has collider"),
            );
            let (pa, pb) = (ea.transform.position, eb.transform.position);
            for (ca, da) in ea.parts(ca) {
                for (cb, db) in eb.parts(cb) {
                    let Some((mut normal, depth)) =
                        pair_contact(ca.shape, pa + da, cb.shape, pb + db)
                    else {
                        continue;
                    };
                    if ca.planar || cb.planar {
                        normal.y = 0.0;
                        let Some(n) = normal.try_normalize() else {
                            continue;
                        };
                        normal = n;
                    }
                    let id_pair = (ea.id().to_bits(), eb.id().to_bits(), trigger);
                    if trigger {
                        if depth > 0.0 {
                            self.touching_next.push(id_pair);
                        }
                        continue;
                    }
                    let rel = ea.velocity.linear - eb.velocity.linear;
                    let yaw = if ea.vehicle.is_some() && eb.compound.is_none() {
                        let (arm, gain) = crate::interaction::yaw_contact(eb, ea, -normal);
                        (gain != 0.).then_some((ib, arm, gain))
                    } else if eb.vehicle.is_some() && ea.compound.is_none() {
                        let (arm, gain) = crate::interaction::yaw_contact(ea, eb, normal);
                        (gain != 0.).then_some((ia, arm, gain))
                    } else {
                        None
                    };
                    let point = if matches!(cb.shape, Shape::Sphere { .. }) {
                        pb + db + support(cb.shape, normal)
                    } else {
                        pa + da + support(ca.shape, -normal)
                    };
                    let mut vn = rel.dot(normal)
                        + yaw.map_or(0., |(i, arm, _)| {
                            entities[i as usize].velocity.angular.y * arm
                        });
                    for (e, n, inv) in [(ea, normal, inv_a), (eb, -normal, inv_b)] {
                        if e.compound.is_some() {
                            vn += lever(e, point, n, inv).0.dot(e.velocity.angular);
                        }
                    }
                    if depth <= 0.0 && vn * dt > depth {
                        continue; // separated and not closing the gap this tick
                    }
                    let e = cfg.combine[1].apply(ba.restitution, bb.restitution, || {
                        ba.restitution.max(bb.restitution)
                    });
                    // Bouncing pairs get their full restitution even when the
                    // contact is still speculative (they meet within this tick),
                    // otherwise the gap closes exactly.
                    let target = if vn < -cfg.restitution_threshold {
                        -e * vn
                    } else if depth < 0.0 {
                        depth / dt
                    } else {
                        0.0
                    };
                    self.touching_next.push(id_pair);
                    self.contacts.push(ContactPoint {
                        point,
                        yaw,
                        a: ia,
                        b: ib,
                        normal,
                        depth,
                        pa,
                        pb,
                        inv_a,
                        inv_b,
                        friction: cfg.combine[0].apply(ba.friction, bb.friction, || {
                            (ba.friction * bb.friction).sqrt()
                        }),
                        target,
                        normal_impulse: 0.0,
                        tangent_impulse: Vec3::ZERO,
                        spin: [(0., 0.); 2],
                    });
                }
            }
        }
    }
    /// Support contacts of dynamic bodies with statics/terrain, so stacks
    /// rest on the ground inside the solver (positions were already pushed
    /// out in `step_body`; these are touching or nearly touching).
    fn static_contacts(
        &mut self,
        entities: &[Entity],
        statics: &StaticColliders,
        cfg: &PhysicsConfig,
    ) {
        if statics.is_empty() && statics.terrain().is_none() {
            return;
        }
        for proxy in &self.proxies {
            let e = &entities[proxy.index as usize];
            let (Some(body), Some(collider)) = (e.body, e.collider) else {
                continue;
            };
            if body.kind != BodyKind::Dynamic || body.trigger {
                continue;
            }
            let p = e.transform.position;
            for (collider, offset) in e.parts(collider) {
                self.gathered.clear();
                statics.gather_with(
                    &collider,
                    p + offset,
                    STATIC_MARGIN,
                    &mut self.scratch,
                    |c, m, obstacle| {
                        let len = self.gathered.len();
                        if e.compound.is_some() {
                            anchors(collider.shape, p + offset, c.normal, obstacle, |point| {
                                self.gathered.push((c, m, point))
                            });
                        }
                        if self.gathered.len() == len {
                            self.gathered.push((
                                c,
                                m,
                                anchor(collider.shape, p + offset, c.normal, obstacle),
                            ));
                        }
                    },
                );
                for (c, m, point) in &self.gathered {
                    let [friction, restitution] = crate::collision::mix_material(
                        body.friction,
                        body.restitution,
                        *m,
                        cfg.combine,
                    );
                    let vn = e.velocity.linear.dot(c.normal);
                    self.contacts.push(ContactPoint {
                        point: *point,
                        yaw: None,
                        a: proxy.index,
                        b: STATIC,
                        normal: c.normal,
                        depth: c.depth,
                        pa: p,
                        pb: Vec3::ZERO,
                        inv_a: body.inv_mass(),
                        inv_b: 0.0,
                        friction,
                        target: if vn < -cfg.restitution_threshold {
                            -restitution * vn
                        } else {
                            0.0
                        },
                        normal_impulse: 0.0,
                        tangent_impulse: Vec3::ZERO,
                        spin: [(0., 0.); 2],
                    });
                }
            }
        }
    }
    // Lever along the normal. Exact inertia for a sphere, isotropic
    // approximation for an axis-aligned box (collision bounds stay fixed).
    fn spin(entities: &[Entity], index: u32, inv: f32, sleep: bool) -> (f32, f32) {
        if inv == 0.0 || index == STATIC {
            return (0., 0.);
        }
        let e = &entities[index as usize];
        if e.vehicle.is_some()
            || e.compound.is_some()
            || (sleep
                && e.collider
                    .is_some_and(|c| matches!(c.shape, Shape::Obb { .. } | Shape::Aabb { .. })))
        {
            return (0., 0.);
        }
        let (r, k) = e.collider.map_or((0., 0.), |c| c.spin_factors());
        (r, k * inv)
    }

    fn solve(&mut self, entities: &mut [Entity], cfg: &PhysicsConfig, sleep: bool) {
        let vel = |entities: &[Entity], i: u32| {
            if i == STATIC {
                Vec3::ZERO
            } else {
                entities[i as usize].velocity.linear
            }
        };
        let kick = |entities: &mut [Entity], c: &ContactPoint, j: Vec3| {
            if let Some((i, _, gain)) = c.yaw {
                entities[i as usize].velocity.angular.y += gain * j.dot(c.normal);
            }
            for (i, inv, sign, (radius, k)) in [
                (c.a, c.inv_a, 1., c.spin[0]),
                (c.b, c.inv_b, -1., c.spin[1]),
            ] {
                if inv == 0. {
                    continue;
                }
                if entities[i as usize].compound.is_some() {
                    let (_, gain) = lever(&entities[i as usize], c.point, c.normal * sign, inv);
                    entities[i as usize].velocity.angular += gain * j.dot(c.normal);
                }
                let v = &mut entities[i as usize].velocity;
                v.linear += j * (sign * inv);
                if radius > 0. {
                    v.angular -= c.normal.cross(j) * (k / radius);
                }
            }
        };
        // Warm start resting contacts (no restitution target) with last
        // tick's impulses: stacks converge within the iteration budget
        // instead of being held up by position correction alone.
        Self::warm_keys(entities, &self.contacts, &mut self.warm_keys);
        for (c, key) in self.contacts.iter_mut().zip(&self.warm_keys) {
            c.spin = [
                Self::spin(entities, c.a, c.inv_a, sleep),
                Self::spin(entities, c.b, c.inv_b, sleep),
            ];
            // Bouncing and speculative pair contacts have a non-zero target.
            if c.target != 0.0 {
                continue;
            }
            let Ok(i) = self.warm.binary_search_by(|w| w.0.cmp(key)) else {
                continue;
            };
            let (_, j, t) = self.warm[i];
            let j = j * WARM_START;
            // Tangent part only within the current friction cone and plane.
            let t = t - c.normal * t.dot(c.normal);
            let t = (t * WARM_START).clamp_length_max(c.friction * j);
            c.normal_impulse = j;
            c.tangent_impulse = t;
            let impulse = c.normal * j + t;
            kick(entities, c, impulse);
        }
        for _ in 0..cfg.iterations {
            self.joints.solve(entities);
            let mut unchanged = self.joints.states().len() == 0;
            for c in &mut self.contacts {
                let k = c.inv_a + c.inv_b;
                let rel = vel(entities, c.a) - vel(entities, c.b);
                let mut vn = rel.dot(c.normal);
                let mut normal_mass = k;
                if let Some((i, arm, gain)) = c.yaw {
                    vn += arm * entities[i as usize].velocity.angular.y;
                    normal_mass += arm * gain;
                }
                for (i, n, inv) in [(c.a, c.normal, c.inv_a), (c.b, -c.normal, c.inv_b)] {
                    if inv > 0. && entities[i as usize].compound.is_some() {
                        let e = &entities[i as usize];
                        let (axis, gain) = lever(e, c.point, n, inv);
                        vn += axis.dot(e.velocity.angular);
                        normal_mass += axis.dot(gain);
                    }
                }
                let mut dj = (c.target - vn) / normal_mass;
                let old = c.normal_impulse;
                c.normal_impulse = (old + dj).max(0.0);
                dj = c.normal_impulse - old;
                unchanged &= dj == 0.;
                let mut impulse = c.normal * dj;
                // Friction against the tangential velocity, bounded by the cone.
                let rel = rel + impulse * k;
                let mut vt = rel - c.normal * rel.dot(c.normal);
                let mut kt = k;
                for (i, (radius, extra)) in [(c.a, c.spin[0]), (c.b, c.spin[1])] {
                    if radius > 0. {
                        vt += c.normal.cross(entities[i as usize].velocity.angular) * radius;
                        kt += extra;
                    }
                }
                if vt.length_squared() > 1e-12 {
                    let max = c.friction * c.normal_impulse;
                    let want = c.tangent_impulse - vt / kt;
                    let clamped = want.clamp_length_max(max);
                    unchanged &= clamped == c.tangent_impulse;
                    impulse += clamped - c.tangent_impulse;
                    c.tangent_impulse = clamped;
                }
                kick(entities, c, impulse);
            }
            // Exact fixed point only. No tolerance and no early exit with joints.
            if unchanged {
                break;
            }
        }
        self.warm.clear();
        for (c, &key) in self.contacts.iter().zip(&self.warm_keys) {
            entities[c.a as usize].record_hit(c.normal_impulse);
            if c.b != STATIC {
                entities[c.b as usize].record_hit(c.normal_impulse);
            }
            if c.target == 0.0 && c.normal_impulse > 0.0 {
                self.warm.push((key, c.normal_impulse, c.tangent_impulse));
            }
        }
        // Keys are unique (occurrence counter), so the order is total.
        self.warm.sort_unstable_by_key(|w| w.0);
    }

    fn correct_positions(&mut self, entities: &mut [Entity], cfg: &PhysicsConfig, sleep: bool) {
        // Position correction, iterated with the current positions so a
        // push on one contact is seen by the next (stacks, statics below).
        if self.contacts.is_empty() {
            return;
        }
        // Keep iterative writes local instead of walking full entity records.
        let positions = &mut self.positions;
        positions.clear();
        positions.extend(entities.iter().map(|e| e.transform.position));
        let passes = if sleep {
            POSITION_ITERATIONS * 3
        } else {
            POSITION_ITERATIONS
        };
        let slop = if sleep { cfg.slop.min(0.001) } else { cfg.slop };
        for pass in 0..passes {
            let mut corrected = false;
            for c in &self.contacts {
                let b = if c.b == STATIC {
                    Vec3::ZERO
                } else {
                    positions[c.b as usize]
                };
                let moved = (positions[c.a as usize] - c.pa) - (b - c.pb);
                let depth = c.depth - moved.dot(c.normal);
                let excess = depth - slop;
                if excess <= 0.0 {
                    continue;
                }
                let push = c.normal * (excess * cfg.correction / (c.inv_a + c.inv_b));
                corrected = true;
                positions[c.a as usize] += push * c.inv_a;
                if c.b != STATIC {
                    positions[c.b as usize] -= push * c.inv_b;
                }
            }
            if !corrected {
                if pass == 0 {
                    return;
                }
                break;
            }
        }
        for (e, p) in entities.iter_mut().zip(positions) {
            e.transform.position = *p;
        }
    }

    fn finish_events(&mut self, entities: &[Entity]) {
        self.touching_next.sort_unstable();
        self.touching_next.dedup();
        if self.touching_next == self.touching {
            return;
        }
        // Begin events (with this tick's impulse) for new pairs.
        for &(a, b, trigger) in &self.touching_next {
            if self.touching.binary_search(&(a, b, trigger)).is_ok() {
                continue;
            }
            self.events.push(CollisionEvent {
                kind: if trigger {
                    EventKind::TriggerEnter
                } else {
                    EventKind::Begin
                },
                a: EntityId::from_bits(a),
                b: EntityId::from_bits(b),
                impulse: 0.,
                normal: Vec3::ZERO,
            });
        }
        // Begins are already sorted by pair. Join solved contacts in one pass
        // instead of scanning the entire solver output for each new pair.
        if !self.events.is_empty() {
            for c in &self.contacts {
                if c.b == STATIC {
                    continue;
                }
                let pair = (entities[c.a as usize].id(), entities[c.b as usize].id());
                if let Ok(i) = self.events.binary_search_by_key(&pair, |ev| (ev.a, ev.b))
                    && c.normal_impulse >= self.events[i].impulse
                {
                    self.events[i].impulse = c.normal_impulse;
                    self.events[i].normal = c.normal;
                }
            }
        }
        for &(a, b, trigger) in &self.touching {
            if self.touching_next.binary_search(&(a, b, trigger)).is_err() {
                self.events.push(CollisionEvent {
                    kind: if trigger {
                        EventKind::TriggerExit
                    } else {
                        EventKind::End
                    },
                    a: EntityId::from_bits(a),
                    b: EntityId::from_bits(b),
                    impulse: 0.0,
                    normal: Vec3::ZERO,
                });
            }
        }
        std::mem::swap(&mut self.touching, &mut self.touching_next);
    }
}

/// Contact between two dynamic shapes: normal from `b` towards `a` and the
/// depth (negative = gap, for spheres; boxes report only overlaps).
fn pair_contact(a: Shape, pa: Vec3, b: Shape, pb: Vec3) -> Option<(Vec3, f32)> {
    match (a, b) {
        (Shape::Sphere { radius: ra }, Shape::Sphere { radius: rb }) => {
            let d = pa - pb;
            let dist = d.length();
            let normal = if dist > 1e-6 { d / dist } else { Vec3::X };
            Some((normal, ra + rb - dist))
        }
        (Shape::Aabb { half: a }, Shape::Aabb { half: b }) => crate::collision::aabb_vs_aabb(
            Aabb::from_center_half(pa, a),
            Aabb::from_center_half(pb, b),
        )
        .map(|c| (c.normal, c.depth)),
        (_, Shape::Sphere { radius }) => {
            contact(a, pa, &StaticShape::Sphere { center: pb, radius }).map(|c| (c.normal, c.depth))
        }
        (_, Shape::Aabb { half }) => contact(
            a,
            pa,
            &StaticShape::Box {
                center: pb,
                half,
                yaw: 0.0,
            },
        )
        .map(|c| (c.normal, c.depth)),
        (_, Shape::Obb { half, rotation }) => contact(
            a,
            pa,
            &StaticShape::OrientedBox {
                center: pb,
                half,
                rotation,
            },
        )
        .map(|c| (c.normal, c.depth)),
    }
}

/// Number of sub-steps a body needs against static colliders this tick.
pub(crate) fn ccd_substeps(shape: Shape, velocity: Vec3, dt: f32, cfg: &PhysicsConfig) -> u32 {
    let size = match shape {
        Shape::Sphere { radius } => radius,
        Shape::Aabb { half } | Shape::Obb { half, .. } => half.min_element(),
    };
    let travel = velocity.length() * dt;
    let allowed = (cfg.ccd_fraction * size).max(1e-3);
    ((travel / allowed).ceil() as u32).clamp(1, 16)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        Collider, Engine, EngineConfig, InputState, StaticShape, Transform, VehicleParams,
    };
    use glam::Vec2;

    #[test]
    fn overlapping_triggers_survive_batch_boundaries() {
        let mut e = engine();
        for _ in 0..130 {
            let mut body = Body::dynamic(1.0);
            body.trigger = true;
            ball(&mut e, Vec3::ZERO, Vec3::ZERO, 0.5, body);
        }
        let mut batches = 0;
        e.step_profiled(&mut |phase| {
            if matches!(phase, Phase::Narrow) {
                batches += 1;
            }
        });
        assert_eq!(batches, 2);
        assert_eq!(e.collision_events().len(), 130 * 129 / 2);
        e.step();
        assert!(e.collision_events().is_empty());
    }

    fn engine() -> Engine {
        let mut e = Engine::new(EngineConfig::default());
        e.set_physics_config(PhysicsConfig {
            gravity: Vec3::ZERO,
            ..Default::default()
        });
        e
    }

    fn ball(e: &mut Engine, p: Vec3, v: Vec3, radius: f32, body: Body) -> EntityId {
        let id = e.spawn(Transform::from_position(p));
        let ent = e.world_mut().get_mut(id).unwrap();
        ent.velocity.linear = v;
        ent.collider = Some(Collider::sphere(radius));
        ent.body = Some(body);
        id
    }

    fn vel(e: &Engine, id: EntityId) -> Vec3 {
        e.world().get(id).unwrap().velocity.linear
    }

    fn pos(e: &Engine, id: EntityId) -> Vec3 {
        e.world().get(id).unwrap().transform.position
    }

    fn momentum(e: &Engine) -> Vec3 {
        e.world()
            .iter()
            .filter_map(|x| {
                x.body.map(|b| {
                    x.velocity.linear
                        * if b.kind == BodyKind::Dynamic {
                            b.mass
                        } else {
                            0.0
                        }
                })
            })
            .sum()
    }

    fn elastic(mass: f32) -> Body {
        Body {
            restitution: 1.0,
            friction: 0.0,
            ..Body::dynamic(mass)
        }
    }

    #[test]
    fn simultaneous_begin_events_keep_their_own_impulses() {
        let mut sim = engine();
        for i in 1..=64 {
            let p = Vec3::X * (64 - i) as f32 * 3.;
            ball(&mut sim, p, Vec3::Z * i as f32 * 0.1, 0.5, elastic(1.));
            ball(&mut sim, p + Vec3::Z, Vec3::ZERO, 0.5, elastic(1.));
        }
        sim.step();
        assert_eq!(sim.collision_events().len(), 64);
        for (i, event) in sim.collision_events().iter().enumerate() {
            assert_eq!(event.a.to_bits(), i as u32 * 2 + 1);
            assert_eq!(event.normal, -Vec3::Z);
            let speed = (i + 1) as f32 * 0.1;
            assert!((event.impulse - vel(&sim, event.b).z).abs() < 1e-5);
            assert!(event.impulse >= 0.49 * speed);
        }
    }

    #[test]
    fn dormant_world_resumes_after_support_removal() {
        let mut sim = Engine::new(Default::default());
        sim.set_motion_options(false, true);
        let floor = sim
            .add_static(StaticShape::Box {
                center: -Vec3::Y,
                half: Vec3::ONE,
                yaw: 0.,
            })
            .unwrap();
        let id = ball(&mut sim, Vec3::Y * 0.5, Vec3::ZERO, 0.5, Body::dynamic(1.));
        for _ in 0..90 {
            sim.step();
        }
        assert_eq!(sim.sleeping_count(), 1);
        assert_eq!(sim.tick(), 90);
        assert!(sim.remove_static(floor));
        sim.step();
        assert_eq!(sim.sleeping_count(), 0);
        assert!(vel(&sim, id).y < 0.);
    }

    #[test]
    fn friction_spins_glancing_spheres() {
        let mut e = engine();
        let body = Body {
            friction: 0.6,
            ..Body::dynamic(1.)
        };
        let a = ball(&mut e, Vec3::ZERO, Vec3::new(1., 0., 1.), 0.5, body);
        ball(&mut e, Vec3::X, Vec3::ZERO, 0.5, body);
        e.step();
        assert!(e.world().get(a).unwrap().velocity.angular.y > 0.);
    }
    #[test]
    fn head_on_equal_masses_swap_velocities() {
        let mut e = engine();
        let a = ball(
            &mut e,
            Vec3::new(-2.0, 0.0, 0.0),
            Vec3::new(5.0, 0.0, 0.0),
            0.5,
            elastic(1.0),
        );
        let b = ball(
            &mut e,
            Vec3::new(2.0, 0.0, 0.0),
            Vec3::new(-5.0, 0.0, 0.0),
            0.5,
            elastic(1.0),
        );
        let p0 = momentum(&e);
        let mut begins = 0;
        for _ in 0..60 {
            e.step();
            begins += e
                .collision_events()
                .iter()
                .filter(|x| x.kind == EventKind::Begin)
                .count();
        }
        assert!((vel(&e, a).x + 5.0).abs() < 1e-3, "{}", vel(&e, a));
        assert!((vel(&e, b).x - 5.0).abs() < 1e-3);
        assert!(momentum(&e).distance(p0) < 1e-3);
        assert_eq!(begins, 1);
        assert!(pos(&e, b).x - pos(&e, a).x >= 1.0 - 0.01);
    }

    #[test]
    fn different_masses_follow_the_elastic_formula() {
        let (m1, m2, v1) = (1.0, 3.0, 6.0);
        let mut e = engine();
        let a = ball(
            &mut e,
            Vec3::new(-2.0, 0.0, 0.0),
            Vec3::new(v1, 0.0, 0.0),
            0.5,
            elastic(m1),
        );
        let b = ball(
            &mut e,
            Vec3::new(1.0, 0.0, 0.0),
            Vec3::ZERO,
            0.5,
            elastic(m2),
        );
        for _ in 0..60 {
            e.step();
        }
        let expect_a = (m1 - m2) / (m1 + m2) * v1;
        let expect_b = 2.0 * m1 / (m1 + m2) * v1;
        assert!((vel(&e, a).x - expect_a).abs() < 1e-3, "{}", vel(&e, a));
        assert!((vel(&e, b).x - expect_b).abs() < 1e-3, "{}", vel(&e, b));
        // Inelastic (e = 0.2): momentum conserved, relative speed × 0.2.
        let mut e = engine();
        let body = |m| Body {
            friction: 0.0,
            ..Body::dynamic(m)
        };
        let a = ball(
            &mut e,
            Vec3::new(-2.0, 0.0, 0.0),
            Vec3::new(v1, 0.0, 0.0),
            0.5,
            body(m1),
        );
        let b = ball(&mut e, Vec3::new(1.0, 0.0, 0.0), Vec3::ZERO, 0.5, body(m2));
        for _ in 0..60 {
            e.step();
        }
        assert!((momentum(&e).x - m1 * v1).abs() < 1e-3);
        assert!(((vel(&e, b).x - vel(&e, a).x) - 0.2 * v1).abs() < 1e-3);
    }

    fn car(e: &mut Engine, x: f32, z: f32, yaw: f32, mass: f32) -> EntityId {
        let id = e.spawn_vehicle(Vec3::new(x, 0.5, z), yaw, VehicleParams::default());
        let ent = e.world_mut().get_mut(id).unwrap();
        ent.collider = Some(Collider {
            planar: true,
            ..Collider::sphere(1.2)
        });
        ent.body = Some(Body {
            gravity_scale: 0.0,
            ..Body::dynamic(mass)
        });
        id
    }

    #[test]
    fn vehicle_side_impact_pushes_the_other_car() {
        let mut e = engine();
        // Car a drives along +Z (yaw 0) into the side of car b.
        let a = car(&mut e, 0.0, -8.0, 0.0, 1200.0);
        let b = car(&mut e, 0.0, 0.0, std::f32::consts::FRAC_PI_2, 1200.0);
        e.world_mut().get_mut(a).unwrap().velocity.linear = Vec3::new(0.0, 0.0, 15.0);
        let mut hit = None;
        for _ in 0..60 {
            e.step();
            if let Some(ev) = e
                .collision_events()
                .iter()
                .find(|x| x.kind == EventKind::Begin)
            {
                hit = Some(*ev);
            }
        }
        let ev = hit.expect("begin event");
        assert!(ev.impulse > 0.0);
        assert!(pos(&e, b).z > 0.5, "b pushed: {}", pos(&e, b));
        // Planar: nobody leaves the ground.
        assert_eq!(pos(&e, a).y, 0.5);
        assert_eq!(pos(&e, b).y, 0.5);
        assert!(pos(&e, b).distance(pos(&e, a)) >= 2.4 - 0.02);
    }

    #[test]
    fn head_on_vehicles_with_different_masses() {
        let mut e = engine();
        let light = car(&mut e, 0.0, -6.0, 0.0, 800.0);
        let heavy = car(&mut e, 0.0, 6.0, std::f32::consts::PI, 2400.0);
        e.world_mut().get_mut(light).unwrap().velocity.linear = Vec3::new(0.0, 0.0, 10.0);
        e.world_mut().get_mut(heavy).unwrap().velocity.linear = Vec3::new(0.0, 0.0, -10.0);
        for _ in 0..40 {
            e.step();
        }
        // The heavy car keeps moving forward (−Z) and drags the light one.
        assert!(vel(&e, light).z < 0.0, "light {}", vel(&e, light));
        assert!(pos(&e, heavy).z - pos(&e, light).z >= 2.4 - 0.02);
    }

    #[test]
    fn multi_vehicle_pile_up_separates_everyone() {
        let mut e = engine();
        let ids: Vec<_> = (0..6)
            .map(|i| car(&mut e, (i % 2) as f32 * 0.4, i as f32 * 3.0, 0.0, 1200.0))
            .collect();
        e.world_mut().get_mut(ids[0]).unwrap().velocity.linear = Vec3::new(0.0, 0.0, 25.0);
        e.set_input(InputState::new(Vec2::new(0.0, 1.0)));
        for _ in 0..180 {
            e.step();
        }
        for i in 0..ids.len() {
            for j in i + 1..ids.len() {
                let d = pos(&e, ids[i]).distance(pos(&e, ids[j]));
                assert!(d >= 2.4 - 0.05, "{i}-{j} overlap {d}");
            }
        }
    }

    #[test]
    fn fast_ball_does_not_tunnel_through_thin_wall() {
        let mut e = engine();
        e.add_static(StaticShape::Box {
            center: Vec3::new(10.0, 0.0, 0.0),
            half: Vec3::new(0.05, 5.0, 5.0),
            yaw: 0.0,
        });
        let b = ball(
            &mut e,
            Vec3::ZERO,
            Vec3::new(300.0, 0.0, 0.0),
            0.2,
            Body {
                restitution: 0.0,
                ..Body::dynamic(1.0)
            },
        );
        for _ in 0..30 {
            e.step();
        }
        assert!(pos(&e, b).x < 10.0, "tunneled: {}", pos(&e, b));
    }

    #[test]
    fn fast_balls_do_not_pass_through_each_other() {
        let mut e = engine();
        let a = ball(
            &mut e,
            Vec3::new(-20.0, 0.0, 0.0),
            Vec3::new(150.0, 0.0, 0.0),
            0.25,
            elastic(1.0),
        );
        let b = ball(
            &mut e,
            Vec3::new(20.0, 0.0, 0.0),
            Vec3::new(-150.0, 0.0, 0.0),
            0.25,
            elastic(1.0),
        );
        for _ in 0..30 {
            e.step();
        }
        assert!(
            pos(&e, a).x < pos(&e, b).x,
            "passed: {} {}",
            pos(&e, a),
            pos(&e, b)
        );
        assert!(vel(&e, a).x < 0.0 && vel(&e, b).x > 0.0);
    }

    #[test]
    fn resting_ball_and_box_stack_stay_still() {
        let mut e = Engine::new(EngineConfig::default());
        e.add_static(StaticShape::Box {
            center: Vec3::new(0.0, -0.5, 0.0),
            half: Vec3::new(20.0, 0.5, 20.0),
            yaw: 0.0,
        });
        let b = ball(
            &mut e,
            Vec3::new(5.0, 2.0, 0.0),
            Vec3::ZERO,
            0.5,
            Body::dynamic(1.0),
        );
        let mut stack = Vec::new();
        for i in 0..3 {
            let id = e.spawn(Transform::from_position(Vec3::new(
                0.0,
                0.5 + i as f32 * 1.0,
                0.0,
            )));
            let ent = e.world_mut().get_mut(id).unwrap();
            ent.collider = Some(Collider::aabb(Vec3::splat(0.5)));
            ent.body = Some(Body::dynamic(10.0));
            stack.push(id);
        }
        for _ in 0..240 {
            e.step();
        }
        let rest = pos(&e, b);
        let tops: Vec<f32> = stack.iter().map(|&s| pos(&e, s).y).collect();
        for _ in 0..600 {
            e.step();
        }
        assert!((pos(&e, b).y - 0.5).abs() < 0.01, "{}", pos(&e, b));
        assert!(pos(&e, b).distance(rest) < 1e-4, "ball drifts");
        for (k, &s) in stack.iter().enumerate() {
            let p = pos(&e, s);
            assert!(
                (p.y - tops[k]).abs() < 1e-3,
                "box {k} drifts {} → {}",
                tops[k],
                p.y
            );
            assert!((p.y - (0.5 + k as f32)).abs() < 0.05, "box {k} at {}", p.y);
            assert!(p.x.abs() < 1e-4 && p.z.abs() < 1e-4);
        }
    }

    /// Regression (M16): without warm starting the floor contact of a
    /// stack, 8 iterations left a constant residual velocity of ~3 cm/s
    /// that position correction had to hold up every tick.
    #[test]
    fn stack_of_four_comes_fully_to_rest() {
        let mut e = Engine::new(EngineConfig::default());
        e.add_static(StaticShape::Box {
            center: Vec3::new(0.0, -0.5, 0.0),
            half: Vec3::new(20.0, 0.5, 20.0),
            yaw: 0.0,
        });
        let stack: Vec<EntityId> = (0..4)
            .map(|i| {
                let id = e.spawn(Transform::from_position(Vec3::new(
                    0.0,
                    0.5 + i as f32,
                    0.0,
                )));
                let ent = e.world_mut().get_mut(id).unwrap();
                ent.collider = Some(Collider::aabb(Vec3::splat(0.5)));
                ent.body = Some(Body::dynamic(10.0));
                id
            })
            .collect();
        for _ in 0..120 {
            e.step();
        }
        let before: Vec<f32> = stack.iter().map(|&s| pos(&e, s).y).collect();
        for _ in 0..1200 {
            e.step();
        }
        for (k, &s) in stack.iter().enumerate() {
            assert!(
                vel(&e, s).length() < 1e-4,
                "box {k} still moves: {}",
                vel(&e, s)
            );
            assert!((pos(&e, s).y - before[k]).abs() < 1e-4, "box {k} drifts");
            // Penetration stays around the slop (5 mm) per contact.
            assert!(
                (pos(&e, s).y - (0.5 + k as f32)).abs() < 0.03,
                "box {k} at {}",
                pos(&e, s).y
            );
        }
    }

    #[test]
    fn friction_converts_sliding_to_rolling() {
        let mut e = Engine::new(EngineConfig::default());
        e.add_static(StaticShape::Box {
            center: Vec3::new(0.0, -0.5, 0.0),
            half: Vec3::new(100.0, 0.5, 100.0),
            yaw: 0.0,
        });
        let b = ball(
            &mut e,
            Vec3::new(0.0, 0.5, 0.0),
            Vec3::new(5.0, 0.0, 0.0),
            0.5,
            Body {
                friction: 0.5,
                ..Body::dynamic(1.0)
            },
        );
        for _ in 0..180 {
            e.step();
        }
        // Solid sphere I=2mr²/5, no rolling resistance.
        let v = vel(&e, b).x;
        assert!((v - 25. / 7.).abs() < 1e-3);
        assert!((v + 0.5 * e.world().get(b).unwrap().velocity.angular.z).abs() < 1e-3);
    }

    #[test]
    fn layers_masks_and_triggers() {
        let mut e = engine();
        let a = ball(
            &mut e,
            Vec3::new(-2.0, 0.0, 0.0),
            Vec3::new(4.0, 0.0, 0.0),
            0.5,
            Body {
                layer: 1,
                mask: 1,
                ..Body::dynamic(1.0)
            },
        );
        let ghost = ball(
            &mut e,
            Vec3::new(0.0, 0.0, 0.0),
            Vec3::ZERO,
            0.5,
            Body {
                layer: 2,
                mask: 2,
                ..Body::dynamic(1.0)
            },
        );
        let zone = ball(
            &mut e,
            Vec3::new(3.0, 0.0, 0.0),
            Vec3::ZERO,
            1.0,
            Body {
                trigger: true,
                ..Body::fixed()
            },
        );
        let mut kinds = Vec::new();
        for _ in 0..120 {
            e.step();
            kinds.extend(e.collision_events().iter().map(|x| (x.kind, x.a, x.b)));
        }
        assert_eq!(vel(&e, ghost), Vec3::ZERO, "masked out");
        assert_eq!(vel(&e, a).x, 4.0, "trigger has no response");
        assert_eq!(
            kinds,
            vec![
                (EventKind::TriggerEnter, a, zone),
                (EventKind::TriggerExit, a, zone)
            ]
        );
    }

    #[test]
    fn kinematic_pushes_dynamic_and_impulse_api() {
        let mut e = engine();
        let k = ball(
            &mut e,
            Vec3::new(-3.0, 0.0, 0.0),
            Vec3::new(3.0, 0.0, 0.0),
            0.5,
            Body::kinematic(),
        );
        let d = ball(
            &mut e,
            Vec3::ZERO,
            Vec3::ZERO,
            0.5,
            Body {
                friction: 0.0,
                ..Body::dynamic(1.0)
            },
        );
        for _ in 0..90 {
            e.step();
        }
        assert_eq!(vel(&e, k).x, 3.0);
        assert!(vel(&e, d).x >= 3.0 - 1e-3);
        assert!(e.apply_impulse(d, Vec3::new(0.0, 0.0, 2.0)));
        assert_eq!(vel(&e, d).z, 2.0);
        assert!(!e.apply_impulse(k, Vec3::X));
    }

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
            let v = Vec3::new(
                ((i * 37) % 11) as f32 - 5.0,
                0.0,
                ((i * 53) % 13) as f32 - 6.0,
            );
            ball(
                &mut e,
                p,
                v,
                0.5,
                Body {
                    friction: 0.6,
                    ..Body::dynamic(1.0)
                },
            );
        }
        e
    }

    #[test]
    fn pit_10_100_1000_is_deterministic_and_stays_in_bounds() {
        for n in [10, 100, 1000] {
            let mut a = pit(n);
            let mut b = pit(n);
            for _ in 0..240 {
                a.step();
                b.step();
            }
            assert_eq!(a.state_hash(), b.state_hash(), "n={n}");
            for ent in a.world().iter() {
                let p = ent.transform.position;
                assert!(p.is_finite(), "n={n}");
                assert!(
                    p.y > 0.4 && p.x.abs() < 59.6 && p.z.abs() < 59.6,
                    "n={n} escaped: {p}"
                );
            }
        }
    }

    #[test]
    fn bodies_do_not_change_phase_one_hashes() {
        // A world without bodies hashes exactly as before (no config, no tags).
        let mut e = Engine::new(EngineConfig::default());
        e.spawn(Transform::from_position(Vec3::ONE));
        let before = e.state_hash();
        e.set_physics_config(PhysicsConfig {
            gravity: Vec3::ZERO,
            ..Default::default()
        });
        assert_eq!(e.state_hash(), before);
    }
}
