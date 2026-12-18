//! Deterministic local navigation shared by walkers and steering agents.
use crate::InputState;
use glam::{Vec2, Vec3, Vec3Swizzles};
use std::collections::VecDeque;

#[derive(Debug, Clone, Copy)]
pub struct Blocker {
    pub center: Vec2,
    pub radius: f32,
}
impl Blocker {
    /// Segment clearance also catches small obstacles between two free cells.
    pub fn crosses(self, from: Vec2, to: Vec2) -> bool {
        let travel = to - from;
        let delta = self.center - from;
        if delta.length_squared() < self.radius * self.radius && delta.dot(travel) <= 0. {
            return false;
        }
        let t = (delta.dot(travel) / travel.length_squared().max(1e-10)).clamp(0., 1.);
        (delta - travel * t).length_squared() < self.radius * self.radius
    }
}

#[derive(Debug, Clone)]
pub struct Navigation {
    cells: Vec<Option<Vec3>>,
    links: Vec<Vec<usize>>,
}
impl Navigation {
    /// Sample static clearance only once. The caller defines terrain and slope rules.
    pub fn sample(
        origin: Vec3,
        radius: u8,
        spacing: f32,
        mut sample: impl FnMut(Vec3) -> Option<Vec3>,
    ) -> Self {
        let side = 2 * usize::from(radius) + 1;
        let mut cells = Vec::with_capacity(side * side);
        let mut links = vec![Vec::new(); side * side];
        for i in 0..side * side {
            let d = Vec3::new(
                (i % side) as f32 - radius as f32,
                0.,
                (i / side) as f32 - radius as f32,
            );
            cells.push(sample(origin + d * spacing));
        }
        for (i, c) in cells.iter().enumerate() {
            let Some(a) = *c else { continue };
            for j in [i + 1, i + side] {
                if j >= cells.len() || (j == i + 1 && j % side == 0) {
                    continue;
                }
                if let Some(b) = cells[j]
                    && (a.y - b.y).abs() <= 0.45 * spacing
                    && sample((a + b) * 0.5).is_some()
                {
                    links[i].push(j);
                    links[j].push(i);
                }
            }
        }
        Self { cells, links }
    }

    /// Nearest reachable goal, or the farthest reachable cell for a patrol.
    pub fn path(&self, from: Vec3, goal: Option<Vec3>, blockers: &[Blocker]) -> Vec<Vec3> {
        self.path_filtered(from, goal, blockers, &[])
    }

    pub(crate) fn cells(&self) -> &[Option<Vec3>] {
        &self.cells
    }

    pub(crate) fn path_filtered(
        &self,
        from: Vec3,
        goal: Option<Vec3>,
        blockers: &[Blocker],
        blocked: &[bool],
    ) -> Vec<Vec3> {
        let Some((start, _)) = self
            .cells
            .iter()
            .enumerate()
            .filter_map(|(i, c)| Some((i, c.as_ref()?.distance_squared(from))))
            .min_by(|a, b| a.1.total_cmp(&b.1))
        else {
            return vec![];
        };
        let mut prev = vec![usize::MAX; self.cells.len()];
        let mut q = VecDeque::from([start]);
        prev[start] = start;
        let mut end = start;
        while let Some(i) = q.pop_front() {
            let a = self.cells[i].unwrap();
            if goal.is_none_or(|p| {
                a.distance_squared(p) < self.cells[end].unwrap().distance_squared(p)
            }) {
                end = i;
            }
            if goal == Some(a) {
                break;
            }
            for &j in &self.links[i] {
                if prev[j] != usize::MAX || blocked.get(j) == Some(&true) {
                    continue;
                }
                let b = self.cells[j].unwrap();
                if blockers.iter().any(|o| o.crosses(a.xz(), b.xz())) {
                    continue;
                }
                prev[j] = i;
                q.push_back(j);
            }
        }
        let mut route = vec![self.cells[end].unwrap()];
        while end != start {
            end = prev[end];
            route.push(self.cells[end].unwrap());
        }
        route.reverse();
        route
    }
}

/// Choose the nearest obstruction in the forward corridor. Fixed slot order
/// resolves exact ties, so a replay needs no extra steering state.
pub fn avoid_traffic(
    goal: Vec2,
    traffic: impl Iterator<Item = Vec2>,
    radius: f32,
    reach: f32,
) -> Vec2 {
    let forward = goal.normalize_or_zero();
    let right = Vec2::new(forward.y, -forward.x);
    let mut limit = reach.min(goal.length());
    let mut steering = None;
    for obstacle in traffic {
        let ahead = forward.dot(obstacle);
        let side = right.dot(obstacle);
        if ahead > 0.05 && ahead < limit && side.abs() < radius {
            limit = ahead;
            let sign = if side >= 0. { -1. } else { 1. };
            steering = Some(forward * ahead + right * (radius * 1.25 - side.abs()) * sign);
        }
    }
    steering.unwrap_or(goal)
}

/// Turn a waypoint into the same inputs as a human controller.
pub fn walk_toward(delta: Vec2) -> InputState {
    let d = delta.normalize_or_zero();
    InputState::new(Vec2::new(d.x, -d.y))
}
pub fn drive_toward(delta: Vec2, yaw: f32, speed: f32, cruise: f32) -> InputState {
    let direction = delta.normalize_or_zero();
    let heading = Vec2::new(yaw.sin(), yaw.cos());
    let turn = heading.perp_dot(direction).atan2(heading.dot(direction));
    let target = (cruise.max(0.) / (1. + turn.abs() * 2.)).min((delta.length() * 10.).sqrt());
    let throttle = if speed < 0.5 && target < 0.5 {
        0.
    } else {
        (target - speed).clamp(-1., 1.)
    };
    InputState::new(Vec2::new((turn * 2.).clamp(-1., 1.), throttle))
}

/// Closed course follower. A geometric lookahead keeps it stateless across replay seeks.
pub fn follow_route(route: &[Vec2], position: Vec2, yaw: f32, speed: f32) -> InputState {
    let Some((index, _)) = route.iter().enumerate().min_by(|(_, a), (_, b)| {
        a.distance_squared(position)
            .total_cmp(&b.distance_squared(position))
    }) else {
        return InputState::default();
    };
    let lookahead = 6. + speed * 0.42;
    for step in 1..=route.len() {
        let delta = route[(index + step) % route.len()] - position;
        if delta.length() >= lookahead {
            return drive_toward(delta, yaw, speed, 14.);
        }
    }
    InputState::default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn narrow_obstacles_between_nodes_and_escape() {
        let map = Navigation::sample(Vec3::ZERO, 2, 1., Some);
        let b = Blocker {
            center: Vec2::X * 0.5,
            radius: 0.1,
        };
        let path = map.path(Vec3::ZERO, Some(Vec3::X), &[b]);
        assert_eq!(path.len(), 4);
        assert!(path.windows(2).all(|p| !b.crosses(p[0].xz(), p[1].xz())));
        assert!(!b.crosses(b.center, Vec2::X));
    }
    #[test]
    fn both_agents_adjust_for_traffic_in_their_lane() {
        let goal = Vec2::Y * 12.;
        for radius in [0.75, 2.] {
            let d = avoid_traffic(goal, [Vec2::Y * 2.].into_iter(), radius, 5.);
            assert!(d.x < 0. && d.y > 0.);
            assert_ne!(drive_toward(d, 0., 4., 10.).move_axis.x, 0.);
            assert_ne!(walk_toward(d).move_axis.x, 0.);
            assert_eq!(
                avoid_traffic(goal, [Vec2::NEG_Y, Vec2::X * 5.].into_iter(), radius, 5.),
                goal
            );
        }
    }
    #[test]
    fn reroutes_and_preserves_endpoints() {
        let map = Navigation::sample(Vec3::ZERO, 3, 1., Some);
        let a = Vec3::X * -2.;
        let b = -a;
        assert_eq!(map.path(a, Some(b), &[]).len(), 5);
        let detour = map.path(
            a,
            Some(b),
            &[Blocker {
                center: Vec2::ZERO,
                radius: 1.,
            }],
        );
        assert_eq!(detour.len(), 7);
        assert_eq!(detour.last(), Some(&b));
        assert!(!detour.contains(&Vec3::ZERO));
    }
    #[test]
    fn both_controller_types_follow_a_waypoint() {
        assert_eq!(walk_toward(Vec2::Y).move_axis, -Vec2::Y);
        assert!(drive_toward(Vec2::X, 0., 5., 12.).move_axis.x < 0.);
        assert!(drive_toward(Vec2::Y, 0., 8., 12.).move_axis.y < 0.);
    }
}
