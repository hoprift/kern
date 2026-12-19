//! Bounded, forward-only stages. The fixed tick never allocates or executes user code.
use super::progression::Progression;
use super::{Fnv1a, InputState};

#[derive(Clone, Debug)]
struct Rule {
    mask: u32,
    after: u32,
    kills: u32,
    cooldown: u32,
    end: u32,
    repeat: bool,
    tests: Vec<[u32; 3]>,
    effects: Vec<[u32; 3]>,
}
#[derive(Clone, Debug)]
struct Stage {
    profile: u32,
    triggers: u32,
    rules: Vec<Rule>,
}
#[derive(Clone, Debug)]
pub(super) struct Story {
    slots: Vec<[u32; 3]>,
    stages: Vec<Stage>,
    bound: u32,
    held: bool,
    economy: Option<Progression>,
    // stage, elapsed, shield, power, cooldown, activated, completed, values
    state: [u32; 23],
}
fn take<const N: usize>(data: &mut &[u32]) -> Option<[u32; N]> {
    let (a, b) = data.split_first_chunk::<N>()?;
    *data = b;
    Some(*a)
}
impl Story {
    pub fn parse(mut data: &[u32], valid: u32) -> Option<Self> {
        let [count, n] = take(&mut data)?;
        if count > 16 || !(1..=16).contains(&n) {
            return None;
        }
        let mut state = [0; 23];
        let mut slots = Vec::new();
        for i in 0..count {
            let slot = take(&mut data)?;
            let [kind, init, max] = slot;
            if kind > 2 || init > max || max > 1_000_000 {
                return None;
            }
            slots.push(slot);
            state[7 + i as usize] = init;
        }
        let mut stages = Vec::new();
        let mut bound = 0;
        for index in 0..n {
            let [profile, len] = take(&mut data)?;
            if profile > 3 || !(1..=32).contains(&len) {
                return None;
            }
            let mut rules = Vec::new();
            for _ in 0..len {
                let [mask, after, kills, cooldown, end, nt, ne] = take(&mut data)?;
                let repeat = end == 4;
                if repeat && (cooldown != 0 || (after == 0 && mask == 0)) {
                    return None;
                }
                let end = if repeat { 0 } else { end };
                if mask & !valid != 0 || nt > 16 || ne > 16 || end > 3 || end == 1 && index + 1 == n
                {
                    return None;
                }
                let mut tests = Vec::new();
                for _ in 0..nt {
                    let [id, min, max] = take(&mut data)?;
                    if min > max || max > slots.get(id as usize)?[2] {
                        return None;
                    }
                    tests.push([id, min, max]);
                }
                let mut effects = Vec::new();
                for _ in 0..ne {
                    let [op, id, value] = take(&mut data)?;
                    if op > 4 || op == 0 && id >= count {
                        return None;
                    }
                    effects.push([op, id, value])
                }
                rules.push(Rule {
                    mask,
                    after,
                    kills,
                    cooldown,
                    end,
                    repeat,
                    tests,
                    effects,
                });
            }
            if !rules.iter().any(|r| r.end == 1 || r.end == 2) {
                return None;
            }
            let triggers = rules.iter().fold(0, |mask, r| mask | r.mask);
            bound |= triggers;
            stages.push(Stage {
                profile,
                triggers,
                rules,
            });
        }
        let economy = if data.is_empty() {
            None
        } else {
            if count > 6
                || stages
                    .iter()
                    .any(|s| s.rules.iter().any(|r| r.cooldown != 0))
            {
                return None;
            }
            Some(Progression::parse(data, valid, &mut state)?)
        };
        Some(Self {
            economy,
            slots,
            stages,
            bound,
            state,
            held: false,
        })
    }
    pub fn enabled(&self, bit: u32) -> bool {
        self.bound & bit == 0 || self.stages[self.state[0] as usize].triggers & bit != 0
    }
    pub fn packet(&self) -> &[u32] {
        &self.state
    }
    pub fn profile(&self) -> u32 {
        self.stages[self.state[0] as usize].profile
    }
    pub fn gear(&self) -> (u32, u32) {
        self.economy
            .as_ref()
            .map_or((0, 0), |_| Progression::gear(&self.state))
    }
    pub fn hash(&self, h: &mut Fnv1a) {
        if let Some(p) = &self.economy {
            p.hash(h)
        }
        h.write_u64(self.held.into());
        for v in self.state {
            h.write_u64(v.into())
        }
    }
    pub fn advance(
        &mut self,
        activated: u32,
        input: InputState,
        kills: u32,
        s: &mut [u32; 9],
        health: u32,
    ) {
        let data = &mut self.state;
        let stage = &self.stages[data[0] as usize];
        data[1] += 1;
        data[5] = 0;
        for v in &mut data[2..5] {
            *v = v.saturating_sub(1)
        }
        if let Some(p) = &mut self.economy {
            p.advance(data, activated, input, kills, (&mut s[2], health));
        }
        let pressed = input.has(1 << 21);
        let edge = pressed && !self.held;
        self.held = pressed;
        for (i, r) in stage.rules.iter().enumerate() {
            let bit = 1 << i;
            if (r.repeat && r.after != 0 && !data[1].is_multiple_of(r.after))
                || (!r.repeat && r.cooldown == 0 && data[6] & bit != 0)
                || (r.cooldown != 0 && (!edge || data[4] > 0))
                || (r.mask != 0 && activated & r.mask == 0)
                || data[1] < r.after
                || kills < r.kills
                || r.tests
                    .iter()
                    .any(|&[id, min, max]| !(min..=max).contains(&data[7 + id as usize]))
            {
                continue;
            }
            // Apply all inventory operations atomically. No partial spending or overflow.
            let mut next = *data;
            let mut hp = s[2];
            let mut points = s[3];
            let mut allowed = true;
            for &[op, id, value] in &r.effects {
                let id = id as usize;
                match op {
                    0 => {
                        if let Some(v) = next[7 + id]
                            .checked_add_signed(value as i32)
                            .filter(|v| *v <= self.slots[id][2])
                        {
                            next[7 + id] = v;
                        } else {
                            allowed = false;
                            break;
                        }
                    }
                    1 => next[2] = next[2].max(value),
                    2 => next[3] = next[3].max(value),
                    3 => hp = hp.saturating_add(value).min(health),
                    _ => points = points.saturating_add(value),
                }
            }
            if !allowed {
                continue;
            }
            *data = next;
            s[2] = hp;
            s[3] = points;
            data[5] |= bit;
            data[6] |= bit;
            if r.cooldown != 0 {
                data[4] = r.cooldown
            }
            if r.end == 1 {
                data[0] += 1;
                data[1] = 0;
                data[6] = 0;
                for (j, &[kind, init, _]) in self.slots.iter().enumerate() {
                    if kind == 1 {
                        data[7 + j] = init
                    }
                }
                break;
            }
            if r.end >= 2 {
                s[0] = r.end - 1;
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn failed_spend_is_atomic_and_truncation_is_rejected() {
        let words = [
            1,
            1,
            2,
            1,
            2,
            0,
            1,
            0,
            0,
            0,
            0,
            2,
            0,
            2,
            0,
            0,
            u32::MAX,
            0,
            0,
            u32::MAX,
        ];
        for i in 0..words.len() {
            assert!(Story::parse(&words[..i], 1).is_none())
        }
        let mut story = Story::parse(&words, 1).unwrap();
        let mut s = [0; 9];
        story.advance(0, InputState::default(), 0, &mut s, 10);
        assert_eq!(story.packet()[7], 1);
        assert_eq!(s[0], 0);
    }
}
