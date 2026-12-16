//! Optional scene events. Observers never feed back into simulation or hashes.
use crate::{EntityId, World};
use glam::Vec3;

#[derive(Debug, Clone)]
struct Zone {
    actor: EntityId,
    key: u32,
    center: Vec3,
    half: Vec3,
    inside: bool,
}

#[derive(Default, Debug, Clone)]
pub struct Signals {
    enabled: bool,
    zones: Vec<Zone>,
    // tick, kind, entity, zone. Keep a hard limit for clients that never drain.
    queue: Vec<u32>,
    dropped: u32,
}

impl Signals {
    pub fn enable(&mut self) {
        self.enabled = true;
    }
    pub fn add(&mut self, actor: EntityId, key: u32, center: Vec3, half: Vec3) -> bool {
        if self.zones.len() >= 256
            || !center.is_finite()
            || !half.is_finite()
            || half.min_element() <= 0.
            || self.zones.iter().any(|z| z.key == key && z.actor == actor)
        {
            return false;
        }
        self.enable();
        self.zones.push(Zone {
            actor,
            key,
            center,
            half,
            inside: false,
        });
        true
    }
    pub(crate) fn emit(&mut self, tick: u64, kind: u32, actor: EntityId, key: u32) {
        if !self.enabled {
            return;
        }
        if self.queue.len() >= 4 * 8192 {
            self.dropped = self.dropped.saturating_add(1);
            return;
        }
        self.queue.extend([tick as u32, kind, actor.to_bits(), key]);
    }
    pub(crate) fn observe(&mut self, world: &World, tick: u64) {
        for i in 0..self.zones.len() {
            let z = &mut self.zones[i];
            let inside = world
                .get(z.actor)
                .is_some_and(|e| (e.transform.position - z.center).abs().cmple(z.half).all());
            if inside != z.inside {
                z.inside = inside;
                let (actor, key) = (z.actor, z.key);
                self.emit(tick, if inside { 1 } else { 2 }, actor, key);
            }
        }
    }
    pub fn drain(&mut self) -> Vec<u32> {
        if self.dropped > 0 {
            self.queue
                .extend([0, 5, 0, std::mem::take(&mut self.dropped)]);
        }
        std::mem::take(&mut self.queue)
    }
}
