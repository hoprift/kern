//! Optional single-player abilities. The high input bits are local to this controller profile.
use super::{Engine, Fnv1a, Game, InputState, Vec3};
use crate::controller::Character;
use glam::Vec2;

const ROLL: u32 = 1 << 16;
const SWAP: u32 = 1 << 17;
const RELOAD: u32 = 1 << 18;
const HEAL: u32 = 1 << 19;
const BOOST: u32 = 1 << 20;
pub(super) const SURVIVAL: u32 = 1;
pub(super) const DEFENSE: u32 = 2;
pub(super) const STEALTH: u32 = 3;
pub(super) const WAVES: u32 = 4;

#[derive(Clone, Debug)]
pub(super) struct Kit {
    pub mode: u32,
    pub waves: u32,
    pub wave: u32,
    pub base: u32,
    pub anchor: Vec3,
    pub alert: u32,
    pub kills: u32,
    pub melee: bool,
    pub magazine: u32,
    pub reserve: u32,
    pub loading: u32,
    pub boost: u32,
    pub roll: u32,
    hz: u32,
    meds: u32,
    boosts: u32,
    stamina: u32,
    exhausted: bool,
    held: u32,
    extra: bool,
    spent: bool,
    direction: Vec2,
    wait: u32,
}
impl Kit {
    fn new([mode, waves, ammo, meds, boosts, extra]: [u32; 6], hz: u32, anchor: Vec3) -> Self {
        Self {
            mode,
            waves,
            wave: 1,
            base: 100,
            anchor,
            alert: 0,
            kills: 0,
            melee: ammo == 0,
            magazine: ammo.min(6),
            reserve: ammo.saturating_sub(6),
            loading: 0,
            boost: 0,
            roll: 0,
            hz,
            meds,
            boosts,
            stamina: hz * 8,
            exhausted: false,
            held: 0,
            extra: extra == 1,
            spent: false,
            direction: Vec2::ZERO,
            wait: 0,
        }
    }
    pub fn detected(&self) -> bool {
        self.alert >= self.hz * 4
    }
    pub fn endless(&self) -> bool {
        matches!(self.mode, SURVIVAL | DEFENSE | WAVES)
    }
    fn packet(&self) -> [u32; 16] {
        [
            self.stamina * 100 / (8 * self.hz),
            self.roll,
            self.melee.into(),
            self.magazine,
            self.reserve,
            self.loading,
            self.meds,
            self.boosts,
            self.boost,
            self.wave,
            self.base,
            (self.alert * 100 / (self.hz * 4)).min(100),
            self.kills,
            self.spent.into(),
            self.exhausted.into(),
            self.wait,
        ]
    }
    pub fn hash(&self, h: &mut Fnv1a) {
        h.write_u64(0x4b495407);
        h.write_f32s(&self.anchor.to_array());
        h.write_f32s(&self.direction.to_array());
        for n in self.packet().into_iter().chain([
            self.mode,
            self.waves,
            self.hz,
            self.stamina,
            self.alert,
            self.held,
            self.extra.into(),
        ]) {
            h.write_u64(n.into())
        }
    }
    fn update(&mut self, c: &mut Character, input: &mut InputState, hp: &mut u32, max: u32) {
        let edge = input.actions & !self.held;
        self.held = input.actions;
        self.roll = self.roll.saturating_sub(1);
        self.wait = self.wait.saturating_sub(1);
        self.boost = self.boost.saturating_sub(1);
        if self.loading > 0 {
            self.loading -= 1;
            if self.loading == 0 {
                let n = (6 - self.magazine).min(self.reserve);
                self.magazine += n;
                self.reserve -= n;
            }
        }
        if edge & SWAP != 0 {
            self.melee = !self.melee;
            self.loading = 0
        }
        if !self.melee
            && self.loading == 0
            && self.reserve > 0
            && self.magazine < 6
            && (edge & RELOAD != 0 || self.magazine == 0 && input.has(InputState::ACTION_ATTACK))
        {
            self.loading = self.hz
        }
        if edge & HEAL != 0 && self.meds > 0 && *hp < max {
            self.meds -= 1;
            *hp = hp.saturating_add(40).min(max)
        }
        if edge & BOOST != 0 && self.boosts > 0 && self.boost == 0 {
            self.boosts -= 1;
            self.boost = self.hz * 6
        }
        let st = &mut c.state;
        if st.grounded {
            self.spent = false
        }
        if self.extra
            && !self.spent
            && !st.grounded
            && st.air_time > c.config.coyote_time
            && edge & InputState::ACTION_JUMP != 0
            && !st.crouching
            && self.roll == 0
        {
            st.air_time = 0.;
            st.velocity.y = 0.;
            self.spent = true
        }
        if edge & ROLL != 0 && self.wait == 0 && st.grounded && self.stamina >= self.hz * 3 {
            self.stamina -= self.hz * 3;
            self.roll = (self.hz * 2 / 5).max(1);
            self.wait = self.hz;
            self.direction = input
                .move_axis
                .try_normalize()
                .unwrap_or(Vec2::new(st.yaw.sin(), -st.yaw.cos()));
        }
        if self.roll > 0 {
            input.actions &= !(InputState::ACTION_RUN | InputState::ACTION_JUMP);
            input.actions |= InputState::ACTION_CROUCH;
            input.move_axis = self.direction;
            st.velocity.x = self.direction.x * 10.;
            st.velocity.z = -self.direction.y * 10.;
        } else if input.has(InputState::ACTION_RUN)
            && !input.has(InputState::ACTION_CROUCH)
            && input.move_axis.length_squared() > 0.01
            && !self.exhausted
        {
            self.stamina = self.stamina.saturating_sub(2);
        } else {
            input.actions &= !InputState::ACTION_RUN;
            self.stamina = (self.stamina + 1).min(self.hz * 8)
        }
        if self.stamina == 0 {
            self.exhausted = true
        }
        if self.stamina >= self.hz * 2 {
            self.exhausted = false
        }
    }
}

impl Game {
    pub(in crate::engine) fn movement(
        &mut self,
        id: super::EntityId,
        c: &mut Character,
        input: &mut InputState,
    ) {
        if self.actor == id
            && !self.ended()
            && let Some(k) = &mut self.kit
        {
            k.update(c, input, &mut self.state[2], self.max_health)
        }
    }
}
impl Engine {
    pub fn configure_kit(&mut self, data: &[u32]) -> bool {
        let Ok(config) = <[u32; 6]>::try_from(data) else {
            return false;
        };
        let [mode, waves, ammo, meds, boosts, extra] = config;
        let Some(g) = self.game.as_mut() else {
            return false;
        };
        let Some(actor) = self.world.get(g.actor) else {
            return false;
        };
        if self.tick != 0
            || self.playback.is_some()
            || self.recording.is_some()
            || g.kit.is_some()
            || actor.character.is_none()
            || mode > 5
            || !(1..=12).contains(&waves)
            || ammo > 999
            || meds > 9
            || boosts > 9
            || extra > 1
            || ((1..=4).contains(&mode) && g.combat.is_none())
            || (!matches!(mode, DEFENSE | WAVES) && waves != 1)
        {
            return false;
        }
        g.kit = Some(Kit::new(
            config,
            (1. / self.config.fixed_dt).round().clamp(1., 1000.) as u32,
            actor.transform.position,
        ));
        true
    }
    pub fn kit_state(&self, out: &mut [u32]) -> bool {
        let Some(k) = self.game.as_ref().and_then(|g| g.kit.as_ref()) else {
            return false;
        };
        if out.len() != 16 {
            return false;
        }
        out.copy_from_slice(&k.packet());
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn setup() -> (Kit, Character) {
        (
            Kit::new([0, 1, 9, 2, 1, 1], 60, Vec3::ZERO),
            Character::new(Default::default(), Vec3::ZERO, 0.),
        )
    }
    #[test]
    fn consumables_and_manual_reload_respect_edges_and_limits() {
        let (mut k, mut c) = setup();
        let mut hp = 30;
        let press = InputState::with_actions(Vec2::ZERO, HEAL | BOOST | RELOAD);
        k.magazine = 1;
        for _ in 0..61 {
            let mut held = press;
            k.update(&mut c, &mut held, &mut hp, 100)
        }
        assert_eq!(
            (hp, k.meds, k.boosts, k.magazine, k.reserve),
            (70, 1, 0, 4, 0)
        );
        for _ in 0..300 {
            k.update(&mut c, &mut InputState::default(), &mut hp, 100)
        }
        assert_eq!(k.boost, 0);
        k.update(
            &mut c,
            &mut InputState::with_actions(Vec2::ZERO, HEAL | SWAP),
            &mut hp,
            100,
        );
        assert_eq!((hp, k.meds, k.melee), (100, 0, true));
    }
    #[test]
    fn sprint_exhausts_and_roll_cannot_repeat_while_held() {
        let (mut k, mut c) = setup();
        c.state.grounded = true;
        let mut hp = 100;
        for _ in 0..240 {
            k.update(
                &mut c,
                &mut InputState::with_actions(Vec2::Y, InputState::ACTION_RUN),
                &mut hp,
                100,
            )
        }
        assert!(k.exhausted);
        for _ in 0..200 {
            k.update(&mut c, &mut InputState::default(), &mut hp, 100)
        }
        assert!(!k.exhausted);
        k.update(
            &mut c,
            &mut InputState::with_actions(Vec2::Y, ROLL),
            &mut hp,
            100,
        );
        assert_eq!(k.roll, 24);
        assert_eq!(c.state.velocity.z, -10.);
        for _ in 0..360 {
            k.update(
                &mut c,
                &mut InputState::with_actions(Vec2::Y, ROLL),
                &mut hp,
                100,
            )
        }
        assert_eq!(k.roll, 0);
    }
    #[test]
    fn air_jump_needs_new_press_and_resets_on_landing() {
        let (mut k, mut c) = setup();
        let mut hp = 100;
        c.state.air_time = 1.;
        let mut jump = InputState::with_actions(Vec2::ZERO, InputState::ACTION_JUMP);
        k.update(&mut c, &mut jump, &mut hp, 100);
        assert!(k.spent);
        k.update(&mut c, &mut InputState::default(), &mut hp, 100);
        c.state.air_time = 1.;
        k.update(&mut c, &mut jump, &mut hp, 100);
        assert_eq!(c.state.air_time, 1.);
        c.state.grounded = true;
        k.update(&mut c, &mut InputState::default(), &mut hp, 100);
        assert!(!k.spent);
    }
}
