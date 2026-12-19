use crate::{Entity, collision::Aabb};

const SIDE: usize = 64;
const LARGE: usize = SIDE * SIDE;
const END: usize = usize::MAX;

fn cell(v: f32) -> i32 {
    (v * 0.25).floor() as i32
}

fn bucket(x: i32, z: i32) -> usize {
    (x as usize % SIDE) + (z as usize % SIDE) * SIDE
}

/// Scratch storage only. Rebuilt once under the same world borrow as all casts.
#[derive(Clone, Debug, Default)]
pub struct QueryGrid {
    heads: Vec<usize>,
    next: Vec<usize>,
}

impl QueryGrid {
    pub(super) fn rebuild(&mut self, entities: &[Entity]) {
        self.heads.resize(LARGE + 1, END);
        self.heads.fill(END);
        self.next.resize(entities.len(), END);
        for (i, e) in entities.iter().enumerate() {
            let Some(c) = e.collider else { continue };
            let mut x0 = i32::MAX;
            let mut x1 = i32::MIN;
            let mut z0 = i32::MAX;
            let mut z1 = i32::MIN;
            for (child, offset) in e.parts(c) {
                let b = child.bounds(e.transform.position + offset);
                x0 = x0.min(cell(b.min.x));
                x1 = x1.max(cell(b.max.x));
                z0 = z0.min(cell(b.min.z));
                z1 = z1.max(cell(b.max.z));
            }
            // Store each entity once at its minimum cell. A one-cell halo
            // covers boundaries. Larger compounds have their own list.
            let key = if x0.abs_diff(x1) <= 1 && z0.abs_diff(z1) <= 1 {
                bucket(x0, z0)
            } else {
                LARGE
            };
            self.next[i] = self.heads[key];
            self.heads[key] = i;
        }
    }

    pub(super) fn visit(&self, area: Aabb, mut visit: impl FnMut(usize)) -> bool {
        let x0 = cell(area.min.x).saturating_sub(1);
        let z0 = cell(area.min.z).saturating_sub(1);
        let x1 = cell(area.max.x);
        let z1 = cell(area.max.z);
        // Keep the walk bounded and never visit a wrapped bucket twice.
        if x0.abs_diff(x1) >= SIDE as u32 || z0.abs_diff(z1) >= SIDE as u32 {
            return false;
        }
        let mut chain = |key: usize| {
            let mut i = self.heads[key];
            while i != END {
                visit(i);
                i = self.next[i];
            }
        };
        chain(LARGE);
        for z in z0..=z1 {
            for x in x0..=x1 {
                chain(bucket(x, z));
            }
        }
        true
    }
}
