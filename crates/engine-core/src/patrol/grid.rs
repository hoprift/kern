//! Conservative XZ footprints on the flat, one-metre patrol lattice.
//! Reuse both masks. Work per moving body is bounded by its covered cells.
use crate::{World, hash::Fnv1a};
use glam::{Vec3, Vec3Swizzles};

pub(super) const RADIUS: u8 = 14;
const N: usize = RADIUS as usize * 2 + 1;
const EDGE: f32 = RADIUS as f32;

#[derive(Clone, Debug)]
pub(super) struct Grid {
    pub blocked: Vec<bool>,
    previous: Vec<bool>,
    pub revision: u32,
}

impl Grid {
    pub fn new(world: &World) -> Self {
        let mut grid = Self {
            blocked: vec![false; N * N],
            previous: vec![false; N * N],
            revision: 0,
        };
        grid.refresh(world);
        grid
    }

    pub fn refresh(&mut self, world: &World) -> bool {
        std::mem::swap(&mut self.blocked, &mut self.previous);
        self.blocked.fill(false);
        for e in world.iter() {
            if e.character.is_some() || e.body.is_none_or(|b| b.trigger) {
                continue;
            }
            let Some(c) = e.collider else {
                continue;
            };
            for (part, offset) in e.parts(c) {
                let bounds = part.bounds(e.transform.position + offset);
                if bounds.min.y >= 1.8 || bounds.max.y <= 0. {
                    continue;
                }
                // Half a cell includes clearance for the character and the links
                // between neighbouring centres. Rotated bodies use their world AABB.
                let lo = (bounds.min.xz() + glam::Vec2::splat(EDGE - 0.5))
                    .ceil()
                    .max(glam::Vec2::ZERO);
                let hi = (bounds.max.xz() + glam::Vec2::splat(EDGE + 0.5))
                    .floor()
                    .min(glam::Vec2::splat(2. * EDGE));
                if lo.x > hi.x || lo.y > hi.y {
                    continue;
                }
                for z in lo.y as usize..=hi.y as usize {
                    self.blocked[z * N + lo.x as usize..=z * N + hi.x as usize].fill(true);
                }
            }
        }
        let changed = self.blocked != self.previous;
        if changed {
            self.revision = self.revision.wrapping_add(1);
        }
        changed
    }

    pub fn opened(&self) -> bool {
        self.previous
            .iter()
            .zip(&self.blocked)
            .any(|(&old, &new)| old && !new)
    }

    pub fn closed(&self, p: Vec3) -> bool {
        let x = (p.x + EDGE) as usize;
        let z = (p.z + EDGE) as usize;
        self.blocked[z * N + x]
    }

    pub fn hash_into(&self, h: &mut Fnv1a) {
        h.write_u64(self.revision as u64);
        for group in self.blocked.chunks(64) {
            h.write_u64(group.iter().fold(0, |bits, &b| (bits << 1) | u64::from(b)));
        }
    }
}
