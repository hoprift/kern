use std::collections::HashMap;

use crate::components::Transform;
use crate::entity::{Entity, EntityId};

/// Owns all entities.
///
/// Entities are stored densely, so iteration (simulation and the batched
/// transform export) is a linear walk. Removal swaps the last entity into
/// the hole, therefore the iteration order is not stable across removals.
#[derive(Debug, Default, Clone)]
pub struct World {
    entities: Vec<Entity>,
    index: HashMap<EntityId, usize>,
    next_id: u32,
}

impl World {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn spawn(&mut self, transform: Transform) -> EntityId {
        self.next_id = self
            .next_id
            .checked_add(1)
            .expect("entity id space exhausted");
        let id = EntityId::from_bits(self.next_id);
        self.index.insert(id, self.entities.len());
        self.entities.push(Entity::new(id, transform));
        id
    }

    /// Removes an entity. Returns `false` if the id is unknown.
    pub fn despawn(&mut self, id: EntityId) -> bool {
        let Some(slot) = self.index.remove(&id) else {
            return false;
        };
        self.entities.swap_remove(slot);
        if let Some(moved) = self.entities.get(slot) {
            self.index.insert(moved.id(), slot);
        }
        true
    }

    pub(crate) fn slot(&self, id: EntityId) -> Option<usize> {
        self.index.get(&id).copied()
    }

    pub fn contains(&self, id: EntityId) -> bool {
        self.index.contains_key(&id)
    }

    pub fn get(&self, id: EntityId) -> Option<&Entity> {
        self.index.get(&id).map(|&slot| &self.entities[slot])
    }

    pub fn get_mut(&mut self, id: EntityId) -> Option<&mut Entity> {
        self.index.get(&id).map(|&slot| &mut self.entities[slot])
    }

    pub fn iter(&self) -> impl ExactSizeIterator<Item = &Entity> {
        self.entities.iter()
    }

    pub(crate) fn as_slice(&self) -> &[Entity] {
        &self.entities
    }

    /// All entities in storage order (the simulation's fixed order).
    pub(crate) fn as_mut_slice(&mut self) -> &mut [Entity] {
        &mut self.entities
    }

    pub fn iter_mut(&mut self) -> impl ExactSizeIterator<Item = &mut Entity> {
        self.entities.iter_mut()
    }

    pub fn len(&self) -> usize {
        self.entities.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entities.is_empty()
    }

    /// Removes all entities and restarts id allocation at 1.
    pub fn clear(&mut self) {
        self.entities.clear();
        self.index.clear();
        self.next_id = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Vec3;

    fn at(x: f32) -> Transform {
        Transform::from_position(Vec3::new(x, 0.0, 0.0))
    }

    #[test]
    fn ids_are_unique_and_start_at_one() {
        let mut world = World::new();
        let a = world.spawn(at(0.0));
        let b = world.spawn(at(1.0));
        assert_eq!(a.to_bits(), 1);
        assert_eq!(b.to_bits(), 2);
        assert_eq!(world.len(), 2);
    }

    #[test]
    fn ids_are_not_reused_after_despawn() {
        let mut world = World::new();
        let a = world.spawn(at(0.0));
        assert!(world.despawn(a));
        let b = world.spawn(at(0.0));
        assert_ne!(a, b);
    }

    #[test]
    fn despawn_keeps_lookup_consistent() {
        let mut world = World::new();
        let ids: Vec<_> = (0..5).map(|i| world.spawn(at(i as f32))).collect();
        assert!(world.despawn(ids[1]));
        assert!(!world.contains(ids[1]));
        assert!(world.get(ids[1]).is_none());
        for (i, &id) in ids.iter().enumerate().filter(|(i, _)| *i != 1) {
            let entity = world.get(id).expect("entity must still exist");
            assert_eq!(entity.id(), id);
            assert_eq!(entity.transform.position.x, i as f32);
        }
        assert_eq!(world.len(), 4);
    }

    #[test]
    fn despawn_unknown_or_twice_returns_false() {
        let mut world = World::new();
        let a = world.spawn(at(0.0));
        assert!(!world.despawn(EntityId::from_bits(99)));
        assert!(world.despawn(a));
        assert!(!world.despawn(a));
    }

    #[test]
    fn clear_restarts_ids() {
        let mut world = World::new();
        world.spawn(at(0.0));
        world.spawn(at(0.0));
        world.clear();
        assert!(world.is_empty());
        assert_eq!(world.spawn(at(0.0)).to_bits(), 1);
    }
}
