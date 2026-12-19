//! Optional run economy. The final ten story values travel in the existing snapshot.
use super::{Fnv1a, InputState};

const SCRAP: usize = 0;
const HERBS: usize = 1;
const COINS: usize = 2;
const TONICS: usize = 3;
const WEAPON: usize = 4;
const ARMOR: usize = 5;
const XP: usize = 6;
const LEVEL: usize = 7;
const KILLS: usize = 8;
const CLAIMED: usize = 9;
const START: usize = 13;
const BUTTONS: u32 = 0xff << 21;

#[derive(Clone, Debug)]
pub(super) struct Progression {
    hz: u32,
    sources: u32,
    price: u32,
    step: u32,
    held: u32,
}

impl Progression {
    pub fn parse(words: &[u32], valid: u32, state: &mut [u32; 23]) -> Option<Self> {
        let &[187, hz, sources, price, step] = words else {
            return None;
        };
        if !(1..=240).contains(&hz)
            || sources & !valid != 0
            || !(1..=6).contains(&price)
            || !(5..=30).contains(&step)
        {
            return None;
        }
        state[START + LEVEL] = 1;
        Some(Self {
            hz,
            sources,
            price,
            step,
            held: 0,
        })
    }

    pub fn hash(&self, h: &mut Fnv1a) {
        h.write_u64(self.held.into());
    }

    pub fn gear(state: &[u32; 23]) -> (u32, u32) {
        (state[START + WEAPON], state[START + ARMOR])
    }

    pub fn advance(
        &mut self,
        state: &mut [u32; 23],
        active: u32,
        input: InputState,
        kills: u32,
        health: (&mut u32, u32),
    ) {
        let (hp, max) = health;
        let (timers, bag) = state.split_at_mut(START);
        let fresh = active & self.sources & !bag[CLAIMED];
        bag[CLAIMED] |= fresh;
        let found = fresh.count_ones();
        let defeated = kills.saturating_sub(bag[KILLS]);
        bag[KILLS] = kills;
        let rewards = found.saturating_add(defeated);
        // Every third kill drops extra metal. Wounded players find more herbs.
        let bonus = kills / 3 - (kills - defeated) / 3;
        for (i, n) in [
            (SCRAP, found * 3 + bonus),
            (HERBS, found),
            (COINS, found * 4),
            (XP, 0),
        ] {
            let per = match i {
                SCRAP => 1,
                HERBS => u32::from(*hp < max / 2),
                COINS => 2,
                _ => 10,
            };
            let count = if i == XP { rewards } else { defeated };
            bag[i] = bag[i]
                .saturating_add(n)
                .saturating_add(count.saturating_mul(per))
                .min(9999);
        }
        bag[LEVEL] = (1 + bag[XP] / self.step).min(10);
        let edge = input.actions & BUTTONS & !self.held;
        self.held = input.actions & BUTTONS;
        // A single rising edge selects one atomic transaction. Reject ambiguous chords.
        if edge.count_ones() != 1 {
            return;
        }
        match edge.trailing_zeros() {
            21 if bag[LEVEL] >= 2 && timers[4] == 0 => {
                timers[2] = timers[2].max(3 * self.hz);
                timers[4] = 10 * self.hz;
                if bag[LEVEL] >= 3 {
                    timers[3] = timers[3].max(3 * self.hz)
                }
            }
            22 if bag[SCRAP] > 0 && bag[HERBS] > 0 && bag[TONICS] < 9 => {
                bag[SCRAP] -= 1;
                bag[HERBS] -= 1;
                bag[TONICS] += 1;
            }
            23 if bag[TONICS] > 0 && *hp < max => {
                bag[TONICS] -= 1;
                *hp = hp.saturating_add(35).min(max);
            }
            24 | 25 => {
                let slot = if edge == 1 << 24 { WEAPON } else { ARMOR };
                let cost = 2 + bag[slot];
                if bag[slot] < 3 && bag[SCRAP] >= cost && bag[LEVEL] >= cost {
                    bag[SCRAP] -= cost;
                    bag[slot] += 1;
                }
            }
            26 if bag[COINS] >= self.price && bag[HERBS] < 9999 => {
                bag[COINS] -= self.price;
                bag[HERBS] += 1;
            }
            27 if bag[SCRAP] > 0 && bag[COINS] < 9999 => {
                bag[SCRAP] -= 1;
                bag[COINS] += 1;
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rewards_transactions_and_unlocks() {
        let mut state = [0; 23];
        let mut p = Progression::parse(&[187, 60, 1, 2, 10], 1, &mut state).unwrap();
        let mut hp = 30;
        let mut step = |button: u32, kills: u32| {
            p.advance(
                &mut state,
                1,
                InputState {
                    actions: button,
                    ..Default::default()
                },
                kills,
                (&mut hp, 100),
            );
            (state, hp)
        };
        let (first, _) = step(1 << 24, 0);
        assert_eq!(Progression::gear(&first), (1, 0));
        assert_eq!(step(1 << 24, 0).0, first);
        assert_eq!(step(1 << 25, 0).0, first);
        assert_eq!(step(1 << 22, 0).0[START + TONICS], 1);
        assert_eq!(step(1 << 23, 0).1, 65);
        assert_eq!(step(1 << 26, 0).0[START + COINS], 2);
        let (bag, _) = step(1 << 27, 3);
        assert_eq!(bag[START + COINS], 9);
        assert_eq!(bag[START + SCRAP], 3);
        let (ability, _) = step(1 << 21, 3);
        assert_eq!(&ability[2..5], &[180, 180, 600]);
        assert_eq!(ability[START + XP], 40);
    }
}
