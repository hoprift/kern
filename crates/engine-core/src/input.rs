use glam::Vec2;

/// Frontend-agnostic input for one simulation tick.
///
/// Frontends translate their devices (keyboard, gamepad, network, replay)
/// into this struct. The core never sees key codes.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct InputState {
    /// Movement on the ground plane. `x` = right, `y` = forward (world −Z).
    /// For vehicles: `x` = steering, `y > 0` = throttle, `y < 0` = brake/reverse.
    /// The length is clamped to 1 so diagonals are not faster.
    pub move_axis: Vec2,
    /// Bit set of digital actions, see the `ACTION_*` constants.
    pub actions: u32,
}

impl InputState {
    /// Handbrake (vehicles): reduces rear grip and allows drifting.
    pub const ACTION_HANDBRAKE: u32 = 1 << 0;
    /// Character: jump (edge-triggered by the controller).
    pub const ACTION_JUMP: u32 = 1 << 1;
    /// Character: run instead of walk.
    pub const ACTION_RUN: u32 = 1 << 2;
    /// Character: crouch (held).
    pub const ACTION_CROUCH: u32 = 1 << 3;
    /// Opt in to directional acceleration for the character controller.
    pub const ACTION_DIRECTIONAL: u32 = 1 << 4;
    pub const ACTION_RESTART: u32 = 1 << 7;
    pub const ACTION_RESPAWN: u32 = 1 << 6;
    pub const ACTION_FOLLOW_ROUTE: u32 = 1 << 5;
    /// Local comparison only. Forward refers to camera space before projecting the axes.
    pub const ACTION_PARKOUR: u32 = 1 << 8;
    pub const ACTION_FORWARD: u32 = 1 << 9;
    /// Arena observer only. Bits 16..31 encode the aim fraction.
    pub const ACTION_SILENT: u32 = 1 << 10;
    /// Releasing jump early reduces upward velocity once.
    pub const ACTION_VARIABLE_JUMP: u32 = 1 << 11;
    /// Route shared local input to one controller type in mixed scenes.
    pub const ACTION_ON_FOOT: u32 = 1 << 12;
    pub const ACTION_DRIVING: u32 = 1 << 13;
    pub const ACTION_USE: u32 = 1 << 14;
    pub const ACTION_ATTACK: u32 = 1 << 15;

    pub fn new(move_axis: Vec2) -> Self {
        Self::with_actions(move_axis, 0)
    }

    pub fn with_actions(move_axis: Vec2, actions: u32) -> Self {
        let move_axis = if move_axis.is_finite() {
            move_axis.clamp_length_max(1.0)
        } else {
            Vec2::ZERO
        };
        Self { move_axis, actions }
    }

    pub fn has(&self, action: u32) -> bool {
        self.actions & action != 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diagonal_input_is_normalized() {
        let input = InputState::new(Vec2::new(1.0, 1.0));
        assert!((input.move_axis.length() - 1.0).abs() < 1e-6);
    }

    #[test]
    fn small_input_is_kept() {
        let input = InputState::new(Vec2::new(0.25, 0.0));
        assert_eq!(input.move_axis, Vec2::new(0.25, 0.0));
    }

    #[test]
    fn non_finite_input_is_ignored() {
        let input = InputState::new(Vec2::new(f32::NAN, 1.0));
        assert_eq!(input.move_axis, Vec2::ZERO);
    }

    #[test]
    fn actions_are_kept() {
        let input = InputState::with_actions(Vec2::ZERO, InputState::ACTION_HANDBRAKE);
        assert!(input.has(InputState::ACTION_HANDBRAKE));
        assert!(!InputState::default().has(InputState::ACTION_HANDBRAKE));
    }
}
