//! Offline Racing. No clock, scene, storage or UI dependencies.
mod action;
mod course;
mod opponents;
mod party;
mod score;
#[cfg(test)]
mod tests;
const DT: f64 = 1. / 120.;
fn crossing(time: f64, d: f64, goal: f64, old: f64) -> f64 {
    time - DT * ((d - goal) / (d - old).max(0.000001)).clamp(0., 1.)
}
fn damp(a: f64, b: f64, k: f64) -> f64 {
    a + (b - a) * (1. - (-k * DT).exp())
}
fn valid(p: &[f64]) -> bool {
    p.iter().all(|n| n.is_finite() && n.abs() < 1e12)
}
/// Fixed packet layouts shared with the Racing adapter. Reject invalid frames before publishing.
pub fn step(stage: u32, p: &mut [f64]) -> bool {
    if !valid(p) {
        return false;
    }
    let ok = match stage {
        1 => course::step(p),
        2 => opponents::routes(p),
        3 => opponents::advance(p),
        4 => action::collect(p, false),
        5 => action::hits(p, false),
        6 => score::skills(p),
        7 => score::field(p),
        8 => score::ghost(p),
        9 => opponents::profile(p),
        10 => score::launch(p),
        11 => course::pace(p),
        12 => action::steer(p),
        13 => opponents::start(p),
        14 => party::field(p),
        15 => action::collect(p, true),
        16 => action::hits(p, true),
        _ => false,
    };
    ok && valid(p)
}
