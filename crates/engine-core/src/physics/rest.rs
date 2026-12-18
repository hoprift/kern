//! Sleep connected bodies together. Static ground must not join unrelated stacks.
use super::{BodyKind, ContactPoint, Entity, STATIC, Shape, Vec3};

#[derive(Debug, Default, Clone)]
pub(super) struct Islands {
    parent: Vec<usize>,
    groups: Vec<Group>,
    drag: Vec<f32>,
}

#[derive(Debug, Clone)]
struct Group {
    idle: u8,
    supported: bool,
    quiet: bool,
}

fn root(parent: &mut [usize], mut i: usize) -> usize {
    while i != parent[i] {
        parent[i] = parent[parent[i]];
        i = parent[i];
    }
    i
}

impl Islands {
    pub(super) fn prepare(
        &mut self,
        entities: &mut [Entity],
        contacts: &mut Vec<ContactPoint>,
        gravity: Vec3,
    ) {
        self.parent.clear();
        self.parent.extend(0..entities.len());
        self.drag.clear();
        self.drag.resize(entities.len(), 0.);
        self.groups.clear();
        self.groups.resize(
            entities.len(),
            Group {
                idle: 30,
                supported: false,
                quiet: true,
            },
        );
        for c in contacts.iter() {
            if c.inv_a > 0. && c.inv_b > 0. {
                let a = root(&mut self.parent, c.a as usize);
                let b = root(&mut self.parent, c.b as usize);
                self.parent[a.max(b)] = a.min(b);
            }
        }
        for (i, e) in entities.iter().enumerate() {
            let r = root(&mut self.parent, i);
            self.parent[i] = r;
            let g = &mut self.groups[r];
            g.idle = g.idle.min(e.idle);
            if e.idle == 30 && e.velocity != Default::default() {
                g.idle = 0;
            }
            g.quiet &= e
                .body
                .is_some_and(|b| b.kind == BodyKind::Dynamic && !b.trigger)
                && e.collider.is_some()
                && e.vehicle.is_none()
                && e.player.is_none()
                && e.character.is_none();
        }
        for c in contacts.iter() {
            if c.depth >= -0.001 {
                for (id, inv, n) in [(c.a, c.inv_a, c.normal), (c.b, c.inv_b, -c.normal)] {
                    if inv > 0. {
                        let drag = &mut self.drag[id as usize];
                        *drag = drag.max(-n.dot(gravity) * c.friction);
                    }
                }
            }
            let (body, base, normal) = if c.inv_b == 0. {
                (c.a, c.b, c.normal)
            } else if c.inv_a == 0. {
                (c.b, c.a, -c.normal)
            } else {
                continue;
            };
            let g = &mut self.groups[self.parent[body as usize]];
            if base != STATIC && entities[base as usize].velocity != Default::default() {
                g.quiet = false;
            }
            if c.depth >= -0.001 && normal.dot(gravity) < 0. {
                g.supported = true;
            }
        }
        for (i, e) in entities.iter_mut().enumerate() {
            let g = &self.groups[self.parent[i]];
            e.idle = if g.supported && g.quiet { g.idle } else { 0 };
        }
        // Keep narrow-phase events and diagnostics but skip solving dormant islands.
        contacts.retain(|c| {
            (c.inv_a > 0. && entities[c.a as usize].idle < 30)
                || (c.inv_b > 0. && entities[c.b as usize].idle < 30)
        });
    }

    pub(super) fn settle(&mut self, entities: &mut [Entity], dt: f32) {
        for (i, e) in entities.iter_mut().enumerate() {
            let g = &mut self.groups[self.parent[i]];
            if !g.supported || e.idle >= 30 {
                continue;
            }
            let v = &mut e.velocity;
            if e.collider
                .is_some_and(|c| matches!(c.shape, Shape::Obb { .. } | Shape::Aabb { .. }))
            {
                // Approximate a broad contact patch resisting residual spin.
                let drag = self.drag[i] * dt;
                v.angular -= v.angular.clamp_length_max(drag);
            }
            if v.linear.length_squared() > 1e-8 || v.angular.length_squared() > 1e-8 {
                g.quiet = false;
            }
        }
        for (i, e) in entities.iter_mut().enumerate() {
            let g = &self.groups[self.parent[i]];
            if g.supported && g.quiet {
                e.idle = (e.idle + 1).min(30);
                if e.idle == 30 {
                    e.velocity = Default::default();
                }
            } else {
                e.idle = 0;
            }
        }
    }
}
