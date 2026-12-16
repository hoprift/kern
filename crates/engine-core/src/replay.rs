//! Input recording and deterministic playback.
//!
//! A replay stores the input of every tick plus state-hash checkpoints.
//! Playing it back from the same initial state must reproduce every
//! checkpoint bit for bit; the first mismatch is reported as divergence.
//!
//! The replay does not store the scene itself. Frontends put whatever they
//! need to rebuild it (scene id, seed, parameters) into the opaque `meta`
//! bytes, and the `initial_hash` verifies that the rebuilt scene matches.
//!
//! Version 3 puts participant count in the reserved u16. Each tick contains
//! one input per slot, and each checkpoint stores one round state per slot.
//! Version 2 appends eight little-endian u32 round fields to each checkpoint.
//! Sessions without rules keep the original version 1 format:
//! ```text
//! "RPLY" u16 version  u16 reserved
//! f64 fixed_dt  u64 start_tick  u64 initial_hash  u32 checkpoint_interval
//! u32 meta_len  meta bytes
//! u32 input_count   input_count × (f32 x, f32 y, u32 actions)
//! u32 checkpoint_count  checkpoint_count × (u64 tick, u64 hash)
//! ```

use glam::Vec2;

use crate::input::InputState;

const MAGIC: &[u8; 4] = b"RPLY";
pub const REPLAY_VERSION: u16 = 3;

#[derive(Debug, Clone, PartialEq)]
pub struct Replay {
    pub fixed_dt: f64,
    /// Engine tick at which recording started.
    pub start_tick: u64,
    /// State hash before the first recorded tick.
    pub initial_hash: u64,
    pub checkpoint_interval: u32,
    /// Opaque frontend data (scene, seed, parameters …).
    pub meta: Vec<u8>,
    pub players: usize,
    pub inputs: Vec<InputState>,
    /// `(tick, state hash after that tick)`; the last entry is the end state.
    pub checkpoints: Vec<(u64, u64)>,
    pub rounds: Vec<[u32; 8]>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ReplayError {
    BadMagic,
    UnsupportedVersion(u16),
    Truncated,
    TrailingBytes,
    InvalidValue(&'static str),
}

impl std::fmt::Display for ReplayError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BadMagic => write!(f, "not a replay (bad magic)"),
            Self::UnsupportedVersion(v) => write!(f, "unsupported replay version {v}"),
            Self::Truncated => write!(f, "replay data is truncated"),
            Self::TrailingBytes => write!(f, "unexpected bytes after replay data"),
            Self::InvalidValue(what) => write!(f, "invalid value: {what}"),
        }
    }
}

impl std::error::Error for ReplayError {}

impl Replay {
    pub fn ticks(&self) -> usize {
        self.inputs.len() / self.players.max(1)
    }
    pub fn duration_ticks(&self) -> u64 {
        self.ticks() as u64
    }

    pub fn final_hash(&self) -> Option<u64> {
        self.checkpoints.last().map(|&(_, h)| h)
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(
            48 + self.meta.len() + self.inputs.len() * 12 + self.checkpoints.len() * 16,
        );
        out.extend_from_slice(MAGIC);
        let version = if self.players > 1 {
            REPLAY_VERSION
        } else if self.rounds.is_empty() {
            1
        } else {
            2
        };
        out.extend_from_slice(&version.to_le_bytes());
        out.extend_from_slice(&(if version == 3 { self.players as u16 } else { 0 }).to_le_bytes());
        out.extend_from_slice(&self.fixed_dt.to_le_bytes());
        out.extend_from_slice(&self.start_tick.to_le_bytes());
        out.extend_from_slice(&self.initial_hash.to_le_bytes());
        out.extend_from_slice(&self.checkpoint_interval.to_le_bytes());
        out.extend_from_slice(&(self.meta.len() as u32).to_le_bytes());
        out.extend_from_slice(&self.meta);
        out.extend_from_slice(&(self.ticks() as u32).to_le_bytes());
        for input in &self.inputs {
            out.extend_from_slice(&input.move_axis.x.to_le_bytes());
            out.extend_from_slice(&input.move_axis.y.to_le_bytes());
            out.extend_from_slice(&input.actions.to_le_bytes());
        }
        out.extend_from_slice(&(self.checkpoints.len() as u32).to_le_bytes());
        for (i, (tick, hash)) in self.checkpoints.iter().enumerate() {
            out.extend_from_slice(&tick.to_le_bytes());
            out.extend_from_slice(&hash.to_le_bytes());
            for state in self.rounds.iter().skip(i * self.players).take(self.players) {
                for n in state {
                    out.extend_from_slice(&n.to_le_bytes());
                }
            }
        }
        out
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Self, ReplayError> {
        let mut r = Reader { bytes, pos: 0 };
        if r.take(4)? != MAGIC {
            return Err(ReplayError::BadMagic);
        }
        let version = r.u16()?;
        if !(1..=REPLAY_VERSION).contains(&version) {
            return Err(ReplayError::UnsupportedVersion(version));
        }
        let reserved = r.u16()? as usize;
        let players = if version == 3 {
            if !(2..=crate::round::MAX_PLAYERS).contains(&reserved) {
                return Err(ReplayError::InvalidValue("players"));
            }
            reserved
        } else {
            1
        };
        let fixed_dt = r.f64()?;
        if !(fixed_dt.is_finite() && fixed_dt > 0.0) {
            return Err(ReplayError::InvalidValue("fixed_dt"));
        }
        let start_tick = r.u64()?;
        let initial_hash = r.u64()?;
        let checkpoint_interval = r.u32()?;
        let meta_len = r.u32()? as usize;
        let meta = r.take(meta_len)?.to_vec();
        let input_count = r.u32()? as usize;
        // Bound the allocation by the actual data length (untrusted input).
        if input_count > r.remaining() / (12 * players) {
            return Err(ReplayError::Truncated);
        }
        let mut inputs = Vec::with_capacity(input_count * players);
        for _ in 0..input_count * players {
            let (x, y, actions) = (r.f32()?, r.f32()?, r.u32()?);
            if !(x.is_finite() && y.is_finite()) {
                return Err(ReplayError::InvalidValue("input"));
            }
            let axis = Vec2::new(x, y);
            if version == 3 {
                // Already clamped at input time. A second normalization can change the last bit.
                if axis.length_squared() > 1.00001 {
                    return Err(ReplayError::InvalidValue("axis"));
                }
                inputs.push(InputState {
                    move_axis: axis,
                    actions,
                });
            } else {
                inputs.push(InputState::with_actions(axis, actions));
            }
        }
        let checkpoint_count = r.u32()? as usize;
        let with_round = version >= 2;
        if checkpoint_count > r.remaining() / (if with_round { 16 + 32 * players } else { 16 }) {
            return Err(ReplayError::Truncated);
        }
        let mut checkpoints = Vec::with_capacity(checkpoint_count);
        let mut rounds = Vec::new();
        let end = start_tick
            .checked_add(input_count as u64)
            .ok_or(ReplayError::InvalidValue("tick"))?;
        let mut expected = start_tick;
        for _ in 0..checkpoint_count {
            let tick = r.u64()?;
            checkpoints.push((tick, r.u64()?));
            if with_round {
                expected = expected.saturating_add(checkpoint_interval as u64).min(end);
                if tick != expected || checkpoint_interval == 0 {
                    return Err(ReplayError::InvalidValue("round tick"));
                }
                for _ in 0..players {
                    let mut state = [0; 8];
                    for n in &mut state {
                        *n = r.u32()?;
                    }
                    rounds.push(state);
                }
            }
        }
        if with_round
            && (checkpoint_interval == 0
                || expected != end
                || checkpoint_count
                    != (input_count as u64)
                        .div_ceil(checkpoint_interval as u64)
                        .max(1) as usize)
        {
            return Err(ReplayError::InvalidValue("round checkpoints"));
        }
        if r.remaining() != 0 {
            return Err(ReplayError::TrailingBytes);
        }
        Ok(Self {
            fixed_dt,
            start_tick,
            initial_hash,
            checkpoint_interval,
            meta,
            players,
            inputs,
            checkpoints,
            rounds,
        })
    }
}

struct Reader<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], ReplayError> {
        let end = self.pos.checked_add(n).ok_or(ReplayError::Truncated)?;
        let slice = self
            .bytes
            .get(self.pos..end)
            .ok_or(ReplayError::Truncated)?;
        self.pos = end;
        Ok(slice)
    }

    fn remaining(&self) -> usize {
        self.bytes.len() - self.pos
    }

    fn array<const N: usize>(&mut self) -> Result<[u8; N], ReplayError> {
        Ok(self.take(N)?.try_into().expect("length checked"))
    }

    fn u16(&mut self) -> Result<u16, ReplayError> {
        Ok(u16::from_le_bytes(self.array()?))
    }

    fn u32(&mut self) -> Result<u32, ReplayError> {
        Ok(u32::from_le_bytes(self.array()?))
    }

    fn u64(&mut self) -> Result<u64, ReplayError> {
        Ok(u64::from_le_bytes(self.array()?))
    }

    fn f32(&mut self) -> Result<f32, ReplayError> {
        Ok(f32::from_le_bytes(self.array()?))
    }

    fn f64(&mut self) -> Result<f64, ReplayError> {
        Ok(f64::from_le_bytes(self.array()?))
    }
}

/// First checkpoint whose hash did not match during playback.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Divergence {
    pub tick: u64,
    pub expected: u64,
    pub actual: u64,
    pub field: Option<usize>,
    pub slot: usize,
}

/// Progress of a running or finished playback.
#[derive(Debug, Clone, PartialEq)]
pub struct PlaybackStatus {
    pub active: bool,
    pub cursor: usize,
    pub length: usize,
    pub checkpoints_checked: usize,
    pub divergence: Option<Divergence>,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Replay {
        Replay {
            fixed_dt: 1.0 / 60.0,
            start_tick: 5,
            initial_hash: 0xABCD,
            checkpoint_interval: 30,
            meta: br#"{"scene":"racing"}"#.to_vec(),
            players: 1,
            inputs: vec![
                InputState::new(Vec2::new(0.5, 1.0)),
                InputState::with_actions(Vec2::new(-1.0, 0.0), InputState::ACTION_HANDBRAKE),
            ],
            checkpoints: vec![(35, 1), (36, 2)],
            rounds: Vec::new(),
        }
    }

    #[test]
    fn roundtrip() {
        let replay = sample();
        assert_eq!(Replay::from_bytes(&replay.to_bytes()), Ok(replay));
    }

    #[test]
    fn rejects_corrupt_data() {
        let bytes = sample().to_bytes();
        assert_eq!(Replay::from_bytes(b"NOPE"), Err(ReplayError::BadMagic));
        assert_eq!(
            Replay::from_bytes(&bytes[..bytes.len() - 1]),
            Err(ReplayError::Truncated)
        );
        let mut extra = bytes.clone();
        extra.push(0);
        assert_eq!(Replay::from_bytes(&extra), Err(ReplayError::TrailingBytes));
        let mut version = bytes.clone();
        version[4] = 99;
        assert_eq!(
            Replay::from_bytes(&version),
            Err(ReplayError::UnsupportedVersion(99))
        );
        assert!(Replay::from_bytes(&[]).is_err());
    }

    #[test]
    fn huge_counts_do_not_allocate() {
        let mut bytes = sample().to_bytes();
        // Overwrite input_count with u32::MAX.
        let pos = 4 + 2 + 2 + 8 + 8 + 8 + 4 + 4 + sample().meta.len();
        bytes[pos..pos + 4].copy_from_slice(&u32::MAX.to_le_bytes());
        assert_eq!(Replay::from_bytes(&bytes), Err(ReplayError::Truncated));
    }
}
