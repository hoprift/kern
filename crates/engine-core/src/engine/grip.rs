//! Bind existing dynamic props. Follow by velocity so contacts still go through physics.
use super::{Engine, EntityId, Fnv1a, InputState, Vec3};

const GRAB: u32 = 1 << 28;
const THROW: u32 = 1 << 29;
const PULL: u32 = 1 << 30;

#[derive(Clone, Debug)]
pub(super) struct Grip {
    actor: EntityId,
    props: Vec<EntityId>,
    held: Option<EntityId>,
    buttons: u32,
}
impl Grip {
    pub fn hash(&self, h: &mut Fnv1a) {
        h.write_u64(0x47524950);
        for id in std::iter::once(&self.actor).chain(&self.props) {
            h.write_u64(id.to_bits().into())
        }
        h.write_u64(self.held.map_or(0, EntityId::to_bits).into());
        h.write_u64(self.buttons.into());
    }
}
impl Engine {
    pub fn configure_grip(&mut self, actor: EntityId, props: &[EntityId]) -> bool {
        if self.tick != 0
            || props.is_empty()
            || props.len() > 64
            || self.world.get(actor).is_none_or(|a| a.character.is_none())
            || props.iter().enumerate().any(|(i, &id)| {
                props[..i].contains(&id)
                    || self.world.get(id).is_none_or(|e| {
                        e.character.is_some()
                            || e.vehicle.is_some()
                            || e.collider.is_none()
                            || e.body
                                .is_none_or(|b| b.inv_mass() <= 0. || b.trigger || b.mass > 40.)
                    })
            })
        {
            return false;
        }
        self.grip = Some(Grip {
            actor,
            props: props.to_vec(),
            held: None,
            buttons: 0,
        });
        true
    }
    pub fn carried(&self) -> Option<EntityId> {
        self.grip.as_ref()?.held
    }
    pub(super) fn interact(&mut self, input: InputState) {
        let Some(g) = &mut self.grip else { return };
        let edge = input.actions & !g.buttons;
        g.buttons = input.actions & (GRAB | THROW);
        let Some(a) = self.world.get(g.actor) else {
            g.held = None;
            return;
        };
        let hand = a.transform.position + Vec3::Y * 1.1;
        let dir = a.transform.rotation * Vec3::Z;
        let reachable = |id: EntityId| {
            let delta = self.world.get(id)?.transform.position - hand;
            let d = delta.length();
            (d < 2.8
                && self
                    .statics
                    .raycast(hand, delta.normalize_or_zero(), d)
                    .is_none())
            .then_some((d, delta))
        };
        if edge & GRAB != 0 {
            if g.held.take().is_some() {
                return;
            }
            g.held = g
                .props
                .iter()
                .filter_map(|&id| {
                    let (d, delta) = reachable(id)?;
                    (delta.dot(dir) > 0.).then_some((id, d))
                })
                .min_by(|a, b| a.1.total_cmp(&b.1))
                .map(|v| v.0);
        }
        let Some(id) = g.held else { return };
        let Some((_, delta)) = reachable(id) else {
            g.held = None;
            return;
        };
        let prop = self.world.get_mut(id).expect("reachable prop");
        let Some(body) = prop.body.filter(|b| b.inv_mass() > 0.) else {
            g.held = None;
            return;
        };
        prop.idle = 0;
        if edge & THROW != 0 {
            prop.velocity.linear = (dir * 12. + Vec3::Y * 4.) / body.mass.max(1.).sqrt();
            g.held = None;
        } else {
            let offset = if input.has(PULL) {
                dir * 1.2 - Vec3::Y * 0.8
            } else {
                dir * 1.5
            };
            prop.velocity.linear = ((offset - delta) * 14.).clamp_length_max(10.);
        }
    }
}
