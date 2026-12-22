//! WebAssembly bridge for Kern between `engine-core` and JavaScript.
//!
//! Design rules:
//! - Per frame: one call for input (`set_input`), one for the simulation
//!   (`update`) and one for the export (`sync` or `sync_matrices`).
//!   No per-entity calls in the frame loop and no JSON.
//! - Exports are packed into reusable `Vec`s that live in WASM memory.
//!   JavaScript reads them through typed-array views on `memory.buffer`
//!   at `*_ptr()` – zero copies, no allocation in steady state.
//! - Entity ids cross the boundary as plain `u32` (`0` = invalid).
//! - Invalid arguments (unknown ids, NaN) are rejected with `false`/`0`
//!   instead of panicking, so a bad call can never poison the simulation.

use engine_core::glam::{Mat4, Quat, Vec2, Vec3};
use engine_core::{
    Body, BodyKind, CHARACTER_PARAM_NAMES, CharacterConfig, Collider, ColliderId, ConvexHull,
    Engine, EngineConfig, Entity, EntityId, Heightfield, InputState, PlanarSpan, PlayerController,
    Replay, Shape, ShapeError, StaticShape, Transform, VEHICLE_PARAM_NAMES, VehicleParams,
    scenarios,
};
use std::sync::Arc;
use wasm_bindgen::prelude::*;

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = performance, js_name = now)]
    fn now_ms() -> f64;
}

/// Floats per entity in the transform buffer:
/// `px py pz | qx qy qz qw | sx sy sz`.
pub const TRANSFORM_STRIDE: usize = 10;

#[wasm_bindgen]
pub fn team_tick(state: &mut [u32], contacts: &[u32]) -> bool {
    engine_core::team::team_tick(state, contacts)
}
#[wasm_bindgen]
pub fn shooter_motion(packet: &mut [f64], boxes: &[f64]) -> bool {
    engine_core::shooter_motion::shooter_motion(packet, boxes)
}

#[wasm_bindgen]
pub fn shooter_weapon(op: u32, packet: &mut [f64]) -> bool {
    engine_core::shooter_weapon::shooter_weapon(op, packet)
}

#[wasm_bindgen]
pub fn shooter_sight(op: u32, packet: &mut [f64]) -> bool {
    engine_core::shooter_sight::shooter_sight(op, packet)
}

#[wasm_bindgen]
pub fn shooter_training(op: u32, packet: &mut [f64]) -> bool {
    engine_core::shooter_training::shooter_training(op, packet)
}

#[wasm_bindgen]
pub fn shot_batch(faces: &[f64], rays: &mut [f64]) -> bool {
    engine_core::shot::shot_batch(faces, rays)
}

#[wasm_bindgen]
pub fn duel_tick(packet: &mut [f64]) -> bool {
    engine_core::duel::duel_tick(packet)
}

#[wasm_bindgen]
pub fn race_stage(stage: u32, packet: &mut [f64]) -> bool {
    engine_core::offline::step(stage, packet)
}

#[wasm_bindgen]
pub fn race_motion(packet: &mut [f64]) -> bool {
    engine_core::vehicle::race_motion(packet)
}
#[wasm_bindgen]
pub fn race_grid(rows: &mut [f64]) -> bool {
    engine_core::race::grid(rows)
}
#[wasm_bindgen]
pub fn race_items(rows: &mut [f64]) -> bool {
    engine_core::race::items(rows)
}
#[wasm_bindgen]
pub fn race_contacts(packet: &mut [f64], bots: &mut [f64], lap: f64) -> bool {
    engine_core::traffic::race_contacts(packet, bots, lap)
}

#[wasm_bindgen]
pub fn traffic(car: &mut [f64], bots: &mut [f64], lap: f64) -> bool {
    engine_core::traffic::traffic(car, bots, lap)
}

#[wasm_bindgen]
pub fn road_pairs(rows: &mut [f64], lap: f64, dt: f64) -> bool {
    engine_core::vehicle::road_pairs(rows, lap, dt)
}

#[wasm_bindgen]
pub fn party_impact(packet: &mut [f64], event: &[f64]) -> bool {
    engine_core::traffic::party_impact(packet, event)
}

#[wasm_bindgen]
pub fn road_events(packet: &mut [f64]) -> bool {
    engine_core::vehicle::road_events(packet)
}

#[wasm_bindgen]
pub fn road_tick(packet: &mut [f64]) -> bool {
    engine_core::vehicle::road_tick(packet)
}
/// Floats per entity in the matrix buffer (column-major 4×4, like Three.js).
pub const MATRIX_STRIDE: usize = 16;
/// Floats per static collider in the debug export:
/// `id kind cx cy cz a b c qx qy qz qw`. Kinds: `0` sphere (`a` = radius),
/// `1` yaw box and `2` rotated box (`a b c` = half extents), `3` cylinder
/// (`a` = radius, `b` = half height, axis = local Y), `4` convex hull
/// (centre = bounds centre; outline via `convex_edges`).
pub const STATIC_STRIDE: usize = 12;
/// Floats per collision event: `kind a b impulse nx ny nz 0` with kind
/// `0` begin, `1` end, `2` trigger enter, `3` trigger exit (ids as floats,
/// exact up to 2^24).
pub const EVENT_STRIDE: usize = 8;

/// Bump when changing the bridge contract used by the public runtime.
#[wasm_bindgen]
pub fn kern_abi() -> u32 {
    1
}

/// Exposes [`TRANSFORM_STRIDE`] so JavaScript does not hard-code it.
#[wasm_bindgen]
pub fn transform_stride() -> u32 {
    TRANSFORM_STRIDE as u32
}

/// Vehicle parameter names in array order, comma separated.
#[wasm_bindgen]
pub fn vehicle_param_names() -> String {
    VEHICLE_PARAM_NAMES.join(",")
}

/// Names of the character config array (`spawn_character`).
#[wasm_bindgen]
pub fn character_param_names() -> String {
    CHARACTER_PARAM_NAMES.join(",")
}

/// Opaque frontend metadata stored in a replay, `None` if the bytes are invalid.
#[wasm_bindgen]
pub fn replay_meta(bytes: &[u8]) -> Option<Vec<u8>> {
    Replay::from_bytes(bytes).ok().map(|r| r.meta)
}

/// Compact JSON summary of a replay (tooling only, not for the frame loop).
/// `{"ok":false,"error":"…"}` for invalid data.
#[wasm_bindgen]
pub fn replay_summary(bytes: &[u8]) -> String {
    match Replay::from_bytes(bytes) {
        Ok(r) => format!(
            r#"{{"ok":true,"ticks":{},"players":{},"fixed_dt":{},"checkpoints":{},"checkpoint_interval":{},"start_tick":{},"initial_hash":"{:016x}","final_hash":"{:016x}","bytes":{}}}"#,
            r.ticks(),
            r.players,
            r.fixed_dt,
            r.checkpoints.len(),
            r.checkpoint_interval,
            r.start_tick,
            r.initial_hash,
            r.final_hash().unwrap_or(0),
            bytes.len()
        ),
        Err(e) => format!(r#"{{"ok":false,"error":"{e}"}}"#),
    }
}

/// Floats in the vehicle telemetry buffer:
/// `speed, forward_speed, lateral_speed, steer, yaw, yaw_rate, drifting, x, z`.
pub const TELEMETRY_LEN: usize = 9;

/// Writes the interpolated transforms of all entities into `out` and their
/// ids into `ids` (same order). Buffers keep their capacity.
pub fn pack_transforms(engine: &Engine, out: &mut Vec<f32>, ids: &mut Vec<u32>) -> usize {
    out.clear();
    ids.clear();
    let count = engine.world().len();
    ids.reserve(count);
    out.reserve(count * TRANSFORM_STRIDE);
    for (id, t) in engine.interpolated_transforms() {
        ids.push(id.to_bits());
        out.extend_from_slice(&[
            t.position.x,
            t.position.y,
            t.position.z,
            t.rotation.x,
            t.rotation.y,
            t.rotation.z,
            t.rotation.w,
            t.scale.x,
            t.scale.y,
            t.scale.z,
        ]);
    }
    ids.len()
}

/// Like [`pack_transforms`] but writes ready-to-upload 4×4 matrices, so a
/// Three.js `InstancedMesh` can copy the whole block with one `set()`.
pub fn pack_matrices(engine: &Engine, out: &mut Vec<f32>, ids: &mut Vec<u32>) -> usize {
    write_matrices(engine.interpolated_transforms(), out, ids)
}

fn write_matrices(
    transforms: impl ExactSizeIterator<Item = (EntityId, Transform)>,
    out: &mut Vec<f32>,
    ids: &mut Vec<u32>,
) -> usize {
    out.clear();
    ids.clear();
    let count = transforms.len();
    ids.reserve(count);
    out.reserve(count * 16);
    for (id, t) in transforms {
        ids.push(id.to_bits());
        out.extend_from_slice(
            &Mat4::from_scale_rotation_translation(t.scale, t.rotation, t.position).to_cols_array(),
        );
    }
    ids.len()
}

/// Normalises a quaternion; zero/non-finite ones stay as they are and are
/// then rejected by shape validation.
fn normalize_quat(q: Quat) -> Quat {
    let len = q.length();
    if len.is_finite() && len > 1e-6 {
        q / len
    } else {
        q
    }
}

fn finite(values: &[f32]) -> bool {
    values.iter().all(|v| v.is_finite())
}

/// The engine as seen from JavaScript.
#[wasm_bindgen]
#[derive(Debug, Clone)]
pub struct WasmEngine {
    engine: Engine,
    rewind: Option<engine_core::rewind::Rewind>,
    buffer: Vec<f32>,
    ids: Vec<u32>,
    telemetry: [f32; TELEMETRY_LEN],
    wheels: [f32; 18],
    feet: [f32; 8],
    statics: Vec<f32>,
    query_hits: Vec<engine_core::collision::queries::Hit>,
    query_data: Vec<u32>,
    query_grid: engine_core::QueryGrid,
    query_stats: engine_core::QueryStats,
    joint_data: Vec<f32>,
    contacts: Vec<f32>,
    events: Vec<f32>,
    breaks: Vec<f32>,
    perception: Vec<f32>,
    patrol: Vec<f32>,
    last_error: String,
}

#[wasm_bindgen]
impl WasmEngine {
    /// Restore the confirmed simulation before replaying local inputs.
    pub fn restore_prediction(&mut self, confirmed: &WasmEngine) {
        self.engine.clone_from(&confirmed.engine);
    }

    pub fn configure_npcs(&mut self, exit: u32, people: &[u32], senses: &[f32]) -> bool {
        self.engine.configure_npcs(exit, people, senses)
    }
    pub fn npc_state(&self, out: &mut [f32]) -> bool {
        self.engine.npc_state(out)
    }
    pub fn configure_kit(&mut self, data: &[u32]) -> bool {
        self.engine.configure_kit(data)
    }
    pub fn kit_state(&self, out: &mut [u32]) -> bool {
        self.engine.kit_state(out)
    }

    pub fn set_route(&mut self, points: &[f32]) -> bool {
        if points.len() > 8192
            || !points.len().is_multiple_of(2)
            || points.iter().any(|p| !p.is_finite())
        {
            return false;
        }
        self.engine.set_route(
            points
                .as_chunks::<2>()
                .0
                .iter()
                .map(|p| Vec2::new(p[0], p[1]))
                .collect(),
        );
        true
    }
    /// One setup call. Each trigger has six bounds and eleven rule words.
    pub fn configure_game(
        &mut self,
        actor: u32,
        limit: u32,
        health: u32,
        bounds: &[f32],
        words: &[u32],
    ) -> bool {
        self.configure_program(actor, limit, health, bounds, words, &[])
    }

    pub fn story_state(&self, out: &mut [u32]) -> bool {
        let Some(data) = self.engine.story_state() else {
            return false;
        };
        if out.len() != data.len() {
            return false;
        }
        out.copy_from_slice(data);
        true
    }

    pub fn configure_program(
        &mut self,
        actor: u32,
        limit: u32,
        health: u32,
        bounds: &[f32],
        words: &[u32],
        program: &[u32],
    ) -> bool {
        if bounds.len() > 192
            || !bounds.len().is_multiple_of(6)
            || words.len() != bounds.len() / 6 * 11
        {
            return false;
        }
        let mut rules = Vec::with_capacity(bounds.len() / 6);
        for (b, w) in bounds
            .as_chunks::<6>()
            .0
            .iter()
            .zip(words.as_chunks::<11>().0)
        {
            if w[1] > 1 || w[9] > 1 {
                return false;
            }
            rules.push(engine_core::GameRule {
                center: Vec3::from_slice(b),
                half: Vec3::from_slice(&b[3..]),
                event: w[0],
                once: w[1] != 0,
                requires: w[2],
                min_score: w[3],
                cost: w[4],
                health: w[5] as i32,
                points: w[6],
                grant: w[7],
                door: (w[8] != 0).then(|| ColliderId::from_bits(w[8])),
                respawn: w[9] != 0,
                outcome: w[10],
            });
        }
        self.engine
            .configure_program(EntityId::from_bits(actor), limit, health, rules, program)
    }

    pub fn bind_mission(&mut self, slots: &[i32], walkable: &[u8]) -> bool {
        self.engine.bind_mission(slots, walkable)
    }

    pub fn configure_combat(
        &mut self,
        range: f32,
        damage: u32,
        cooldown: u32,
        clear: bool,
        data: &[f32],
    ) -> bool {
        use engine_core::{EnemySpec, Weapon};
        let (rows, tail) = data.as_chunks::<12>();
        if rows.len() > 12 || !tail.is_empty() || !data.iter().all(|n| n.is_finite()) {
            return false;
        }
        let specs = rows
            .iter()
            .map(|r| EnemySpec {
                home: Vec2::new(r[0], r[1]),
                patrol: Vec2::new(r[2], r[3]),
                speed: r[4],
                sight: r[5],
                health: r[6] as u32,
                weapon: Weapon {
                    range: r[7],
                    damage: r[8] as u32,
                    cooldown: r[9] as u32,
                },
                windup: r[10] as u32,
                reward: r[11] as u32,
            })
            .collect::<Vec<_>>();
        self.engine.configure_combat(
            Weapon {
                range,
                damage,
                cooldown,
            },
            clear,
            &specs,
        )
    }

    pub fn combat_state(&self, out: &mut [f32]) -> bool {
        self.engine.combat_state(out)
    }

    pub fn configure_conditions(&mut self, words: &[u32]) -> bool {
        self.engine.configure_conditions(words)
    }

    pub fn game_state(&self, out: &mut [u32]) -> bool {
        let Some(s) = self.engine.game_state() else {
            return false;
        };
        if out.len() == s.len() + 1 {
            out[s.len()] = self.engine.game_activations();
        } else if out.len() != s.len() {
            return false;
        }
        out[..s.len()].copy_from_slice(&s);
        true
    }

    /// Setup-only packets: header, ground poses (xyz/yaw), boxes (xyz/half/yaw), points.
    pub fn configure_round(
        &mut self,
        actor: u32,
        header: &[u32],
        poses: &[f32],
        boxes: &[f32],
        points: &[u32],
    ) -> bool {
        use engine_core::round::{Rules, Spawn, Zone};
        if header.len() != 4
            || header[3] > 1
            || poses.len() > 256
            || !poses.len().is_multiple_of(4)
            || points.len() > 64
            || boxes.len() != points.len() * 7
        {
            return false;
        }
        let spawns = poses
            .as_chunks::<4>()
            .0
            .iter()
            .map(|p| Spawn {
                feet: Vec3::from_slice(p),
                yaw: p[3],
            })
            .collect();
        let zones = boxes
            .as_chunks::<7>()
            .0
            .iter()
            .zip(points)
            .map(|(z, &points)| Zone {
                center: Vec3::from_slice(z),
                half: Vec3::from_slice(&z[3..]),
                yaw: z[6],
                points,
            })
            .collect();
        self.engine.configure_round(
            EntityId::from_bits(actor),
            Rules {
                countdown: header[0],
                limit: header[1],
                target: header[2],
                ordered: header[3] != 0,
                spawns,
                zones,
            },
        )
    }
    pub fn configure_players(&mut self, roles: &[u8]) -> bool {
        self.engine.configure_players(roles)
    }
    pub fn set_inputs(&mut self, packet: &[f32]) -> bool {
        let n = self.engine.player_count();
        if packet.len() != n * 3 {
            return false;
        }
        let mut inputs = [InputState::default(); engine_core::round::MAX_PLAYERS];
        for (input, cmd) in inputs.iter_mut().zip(packet.as_chunks::<3>().0) {
            if !finite(cmd) || cmd[2].fract() != 0. || !(0.0..=255.).contains(&cmd[2]) {
                return false;
            }
            *input = InputState::with_actions(Vec2::new(cmd[0], cmd[1]), cmd[2] as u32);
        }
        self.engine.set_inputs(&inputs[..n])
    }
    pub fn standings(&self, out: &mut [u32]) -> bool {
        self.engine.standings(out)
    }
    pub fn round_state(&self, out: &mut [u32]) -> bool {
        let Some(state) = self.engine.round_state() else {
            return false;
        };
        if out.len() != state.len() {
            return false;
        }
        out.copy_from_slice(&state);
        true
    }

    pub fn enable_signals(&mut self) {
        self.engine.signals.enable();
    }
    pub fn watch_zone(&mut self, actor: u32, key: u32, bounds: &[f32]) -> bool {
        let id = EntityId::from_bits(actor);
        if bounds.len() != 6 || !self.engine.world().contains(id) {
            return false;
        }
        self.engine.signals.add(
            id,
            key,
            Vec3::from_slice(bounds),
            Vec3::from_slice(&bounds[3..]),
        )
    }
    /// One registration at load time. Volumes never enter the solid collider set.
    pub fn watch_volume(&mut self, actor: u32, key: u32, kind: u32, data: &[f32]) -> bool {
        let id = EntityId::from_bits(actor);
        if !self.engine.world().contains(id) || data.len() < 10 || data.len() > 192 {
            return false;
        }
        let center = Vec3::from_slice(data);
        let half = Vec3::from_slice(&data[3..]);
        let rotation = normalize_quat(Quat::from_xyzw(data[6], data[7], data[8], data[9]));
        let shape = match kind {
            0 => StaticShape::Sphere {
                center,
                radius: half.x,
            },
            2 => StaticShape::OrientedBox {
                center,
                half,
                rotation,
            },
            3 => StaticShape::Cylinder {
                center,
                radius: half.x,
                half_height: half.y,
                rotation,
            },
            4 if data.len().is_multiple_of(3) => {
                let pts: Vec<_> = data
                    .as_chunks::<3>()
                    .0
                    .iter()
                    .map(|p| Vec3::from_array(*p))
                    .collect();
                let Ok(h) = ConvexHull::new(&pts) else {
                    return false;
                };
                StaticShape::Convex(Arc::new(h))
            }
            5 => StaticShape::Capsule {
                center,
                radius: half.x,
                segment: half.y,
                rotation,
            },
            _ => return false,
        };
        self.engine.signals.watch(id, key, shape)
    }
    pub fn drain_signals(&mut self) -> Vec<u32> {
        self.engine.signals.drain()
    }
    pub fn start_exploring(&mut self, car: u32) -> Vec<u32> {
        if !self.engine.start_exploring(EntityId::from_bits(car)) {
            return vec![];
        }
        let (driver, npc, _) = self.engine.exploration().unwrap();
        vec![driver.to_bits(), npc.to_bits()]
    }
    /// Two animation records [speed, vertical speed, air time, flags] followed by seat status.
    pub fn explore_state(&self, out: &mut [f32]) {
        let Some((a, b, riding)) = self.engine.exploration() else {
            return;
        };
        if out.len() != 9 {
            return;
        }
        for (i, id) in [a, b].into_iter().enumerate() {
            let Some(c) = self.engine.world().get(id).and_then(|e| e.character) else {
                return;
            };
            let s = c.state;
            out[i * 4] = (s.velocity.x * s.velocity.x + s.velocity.z * s.velocity.z).sqrt();
            out[i * 4 + 1] = s.velocity.y;
            out[i * 4 + 2] = s.air_time;
            out[i * 4 + 3] = (u8::from(s.grounded)
                | u8::from(s.crouching) << 1
                | u8::from(s.jumped) << 2) as f32;
        }
        out[8] = u8::from(riding) as f32;
    }
    pub fn riding(&self) -> bool {
        self.engine.exploration().is_some_and(|s| s.2)
    }

    /// Creates an engine. `arena_half_extent <= 0` disables the arena
    /// border; `tick_rate` is the simulation frequency in Hz (e.g. 60).
    #[wasm_bindgen(constructor)]
    pub fn new(arena_half_extent: f32, tick_rate: f64) -> WasmEngine {
        let config = EngineConfig {
            arena_half_extent: (arena_half_extent > 0.0).then_some(arena_half_extent),
            ..EngineConfig::default()
        };
        let mut engine = Engine::new(config);
        engine.set_tick_rate(tick_rate);
        WasmEngine {
            engine,
            rewind: None,
            buffer: Vec::new(),
            ids: Vec::new(),
            telemetry: [0.0; TELEMETRY_LEN],
            wheels: [0.; 18],
            feet: [0.; 8],
            statics: Vec::new(),
            query_hits: Vec::new(),
            query_data: Vec::new(),
            query_grid: Default::default(),
            query_stats: Default::default(),
            joint_data: Vec::new(),
            contacts: Vec::new(),
            events: Vec::new(),
            breaks: Vec::new(),
            perception: Vec::new(),
            patrol: Vec::new(),
            last_error: String::new(),
        }
    }

    // --- Entities -------------------------------------------------------

    /// Spawns an entity with a uniform scale. Returns its id or `0` for
    /// non-finite arguments.
    pub fn spawn(&mut self, x: f32, y: f32, z: f32, scale: f32) -> u32 {
        if !finite(&[x, y, z, scale]) {
            return 0;
        }
        let transform = Transform::from_position(Vec3::new(x, y, z)).with_scale(Vec3::splat(scale));
        self.engine.spawn(transform).to_bits()
    }

    /// Spawns `count` seeded random cubes (see `engine_core::scenarios`).
    /// Their ids are consecutive; returns the first id (`0` if count is 0).
    pub fn spawn_swarm(&mut self, count: u32, seed: u32, half_extent: f32) -> u32 {
        let ids = scenarios::spawn_swarm(&mut self.engine, count, u64::from(seed), half_extent);
        ids.first().map_or(0, |id| id.to_bits())
    }

    /// Removes an entity. Returns `false` if the id is unknown.
    pub fn despawn(&mut self, id: u32) -> bool {
        self.engine.despawn(EntityId::from_bits(id))
    }

    /// Sets the linear velocity in units per second.
    pub fn set_velocity(&mut self, id: u32, x: f32, y: f32, z: f32) -> bool {
        finite(&[x, y, z]) && self.with_entity(id, |e| e.velocity.linear = Vec3::new(x, y, z))
    }

    /// Sets the angular velocity (scaled axis, radians per second).
    pub fn set_angular_velocity(&mut self, id: u32, x: f32, y: f32, z: f32) -> bool {
        finite(&[x, y, z]) && self.with_entity(id, |e| e.velocity.angular = Vec3::new(x, y, z))
    }

    /// Lets the entity be driven by `set_input`.
    pub fn set_player(&mut self, id: u32, speed: f32) -> bool {
        finite(&[speed]) && self.with_entity(id, |e| e.player = Some(PlayerController { speed }))
    }

    // --- Vehicles -------------------------------------------------------

    /// Spawns a vehicle with default parameters, facing `yaw` (rad).
    pub fn spawn_vehicle(&mut self, x: f32, y: f32, z: f32, yaw: f32) -> u32 {
        if !finite(&[x, y, z, yaw]) {
            return 0;
        }
        self.engine
            .spawn_vehicle(Vec3::new(x, y, z), yaw, VehicleParams::default())
            .to_bits()
    }

    // --- Character controller (M11) -----------------------------------

    /// Spawns a character with its feet at (x,y,z), also its respawn point.
    /// `config` in `character_param_names` order; empty = defaults.
    /// Returns 0 for invalid values (see `last_error`).
    pub fn spawn_character(&mut self, x: f32, y: f32, z: f32, yaw: f32, config: &[f32]) -> u32 {
        let cfg = if config.is_empty() {
            Some(CharacterConfig::default())
        } else {
            CharacterConfig::from_array(config)
        };
        match cfg.and_then(|c| self.engine.spawn_character(Vec3::new(x, y, z), yaw, c)) {
            Some(id) => id.to_bits(),
            None => {
                self.last_error = "CHARACTER_INVALID".into();
                0
            }
        }
    }

    /// Replaces a character's config (keeps its state). False if invalid.
    pub fn set_character_config(&mut self, id: u32, config: &[f32]) -> bool {
        let Some(cfg) = CharacterConfig::from_array(config) else {
            return false;
        };
        self.with_entity(id, |e| {
            e.character.as_mut().map(|c| c.config = cfg).is_some()
        })
    }

    pub fn character_config(&self, id: u32) -> Vec<f32> {
        self.engine
            .world()
            .get(EntityId::from_bits(id))
            .and_then(|e| e.character)
            .map_or_else(Vec::new, |c| c.config.to_array().to_vec())
    }

    /// Character state for UI/animation: `[vx, vy, vz, gnx, gny, gnz,
    /// yaw, air_time, height, flags]`; flags: 1 grounded, 2 crouching,
    /// 4 stepped, 8 jumped, 16 landed (the last three: during the last tick).
    pub fn character_state(&self, id: u32) -> Vec<f32> {
        let Some(c) = self
            .engine
            .world()
            .get(EntityId::from_bits(id))
            .and_then(|e| e.character)
        else {
            return Vec::new();
        };
        let s = c.state;
        let flags = u8::from(s.grounded)
            | u8::from(s.crouching) << 1
            | u8::from(s.stepped) << 2
            | u8::from(s.jumped) << 3
            | u8::from(s.landed) << 4;
        let mut out = Vec::with_capacity(10);
        out.extend_from_slice(&s.velocity.to_array());
        out.extend_from_slice(&s.ground_normal.to_array());
        out.extend_from_slice(&[s.yaw, s.air_time, c.current_height(), f32::from(flags)]);
        out
    }

    /// Sets a new spawn point (feet) and heading.
    pub fn set_character_spawn(&mut self, id: u32, x: f32, y: f32, z: f32, yaw: f32) -> bool {
        if !finite(&[x, y, z, yaw]) {
            return false;
        }
        self.with_entity(id, |e| {
            e.character
                .as_mut()
                .map(|c| {
                    c.state.spawn = Vec3::new(x, y, z);
                    c.state.spawn_yaw = yaw;
                })
                .is_some()
        })
    }

    pub fn respawn_character(&mut self, id: u32) -> bool {
        self.engine.respawn_character(EntityId::from_bits(id))
    }

    /// Replaces the vehicle parameters (array in `vehicle_param_names` order).
    /// Returns `false` for unknown ids, non-vehicles or invalid values.
    pub fn set_vehicle_params(&mut self, id: u32, params: &[f32]) -> bool {
        let Some(params) = VehicleParams::from_slice(params) else {
            return false;
        };
        self.with_vehicle(id, |v| v.params = params)
    }

    /// Current vehicle parameters, empty if `id` is not a vehicle.
    pub fn vehicle_params(&self, id: u32) -> Vec<f32> {
        self.engine
            .world()
            .get(EntityId::from_bits(id))
            .and_then(|e| e.vehicle)
            .map_or_else(Vec::new, |v| v.params.to_array().to_vec())
    }

    /// Default vehicle parameters.
    pub fn default_vehicle_params() -> Vec<f32> {
        VehicleParams::default().to_array().to_vec()
    }

    /// Puts a vehicle back to a pose at rest; keeps its parameters.
    pub fn reset_vehicle(&mut self, id: u32, x: f32, y: f32, z: f32, yaw: f32) -> bool {
        if !finite(&[x, y, z, yaw]) {
            return false;
        }
        self.with_entity(id, |e| {
            let Some(vehicle) = e.vehicle.as_mut() else {
                return false;
            };
            vehicle.reset(yaw);
            let rotation = vehicle.rotation();
            e.velocity = Default::default();
            e.teleport(Transform {
                rotation,
                ..Transform::from_position(Vec3::new(x, y, z))
            });
            true
        })
    }

    pub fn enable_suspension(&mut self, id: u32) -> bool {
        if self.engine.tick() != 0 {
            return false;
        }
        self.with_vehicle(id, |v| v.suspension = Some(Default::default()))
    }

    /// Valid after vehicle_telemetry. Six chassis values then four travel/load/grip triples.
    pub fn wheels_ptr(&self) -> *const f32 {
        self.wheels.as_ptr()
    }

    /// Fills the telemetry buffer for one vehicle (no allocation).
    /// Returns `false` if `id` is not a vehicle. Read via `telemetry_ptr`.
    pub fn vehicle_telemetry(&mut self, id: u32) -> bool {
        let Some(e) = self.engine.world().get(EntityId::from_bits(id)) else {
            return false;
        };
        let Some(v) = e.vehicle else {
            return false;
        };
        let s = v.state;
        let p = e.transform.position;
        self.wheels = v.suspension.map_or([0.; 18], |s| s.packet());
        self.telemetry = [
            e.velocity.linear.length(),
            s.forward_speed,
            s.lateral_speed,
            s.steer,
            s.yaw,
            s.yaw_rate,
            f32::from(u8::from(s.drifting)),
            p.x,
            p.z,
        ];
        true
    }

    pub fn telemetry_ptr(&self) -> *const f32 {
        self.telemetry.as_ptr()
    }

    /// One diagnostic batch at the first differing tick. Each row has an ID,
    /// 16 exact motion words and seven low/high component hash pairs.
    pub fn replay_snapshot(&self) -> Vec<u32> {
        let mut words = Vec::with_capacity(self.engine.world().len() * 31);
        for e in self.engine.world().iter() {
            words.push(e.id().to_bits());
            let (t, v) = (e.transform, e.velocity);
            words.extend(t.position.to_array().map(f32::to_bits));
            words.extend(t.rotation.to_array().map(f32::to_bits));
            words.extend(t.scale.to_array().map(f32::to_bits));
            words.extend(v.linear.to_array().map(f32::to_bits));
            words.extend(v.angular.to_array().map(f32::to_bits));
            for h in e.component_hashes() {
                words.extend([h as u32, (h >> 32) as u32]);
            }
        }
        words
    }

    /// Inspector data for one entity:
    /// `[px py pz, qx qy qz qw, sx sy sz, vx vy vz, ax ay az,
    /// collider_kind (0 none, 1 sphere, 2 aabb, 3 obb), collider_size (radius or
    /// largest half extent), flags (1 vehicle, 2 player, 4 planar, 8 dynamic body, 16 trigger)]`,
    /// empty if unknown.
    /// Allocates; meant for UI, not for the frame loop over all entities.
    pub fn entity_info(&self, id: u32) -> Vec<f32> {
        let Some(e) = self.engine.world().get(EntityId::from_bits(id)) else {
            return Vec::new();
        };
        let (t, v) = (e.transform, e.velocity);
        let mut out = Vec::with_capacity(19);
        out.extend_from_slice(&t.position.to_array());
        out.extend_from_slice(&t.rotation.to_array());
        out.extend_from_slice(&t.scale.to_array());
        out.extend_from_slice(&v.linear.to_array());
        out.extend_from_slice(&v.angular.to_array());
        let (kind, size) = match e.collider.map(|c| c.shape) {
            None => (0.0, 0.0),
            Some(Shape::Sphere { radius }) => (1.0, radius),
            Some(Shape::Aabb { half }) => (2.0, half.max_element()),
            Some(Shape::Obb { half, .. }) => (3.0, half.max_element()),
        };
        let flags = u8::from(e.vehicle.is_some())
            | (u8::from(e.player.is_some()) << 1)
            | (u8::from(e.collider.is_some_and(|c| c.planar)) << 2)
            | (u8::from(e.body.is_some_and(|b| b.kind == BodyKind::Dynamic)) << 3)
            | (u8::from(e.body.is_some_and(|b| b.trigger)) << 4)
            | (u8::from(e.character.is_some()) << 5);
        out.extend_from_slice(&[kind, size, f32::from(flags)]);
        out
    }

    // --- Simulation -----------------------------------------------------

    /// Movement input: `x` = right/steer, `y` = forward/throttle (length
    /// clamped to 1); `actions` = bit set (`1` = handbrake).
    pub fn set_input(&mut self, x: f32, y: f32, actions: u32) {
        self.engine
            .set_input(InputState::with_actions(Vec2::new(x, y), actions));
    }

    /// Advances by a frame time in seconds; returns the executed ticks.
    pub fn update(&mut self, frame_dt: f64) -> u32 {
        let steps = self.engine.update(frame_dt);
        if steps > 0
            && let Some(history) = &mut self.rewind
        {
            history.capture(&self.engine);
        }
        steps
    }

    pub fn enable_rewind(&mut self, ids: &[u32]) -> bool {
        let actors: Vec<_> = ids.iter().copied().map(EntityId::from_bits).collect();
        self.rewind = engine_core::rewind::Rewind::new(&self.engine, &actors);
        self.rewind.is_some()
    }

    pub fn rewind_gap(&self, tick: u32, a: u32, b: u32) -> Option<f32> {
        self.rewind
            .as_ref()?
            .gap(&self.engine, u64::from(tick), a as usize, b as usize)
    }

    pub fn rewind_ray(&self, tick: u32, seat: u32, direction: &[f32], range: f32) -> Vec<f32> {
        if direction.len() != 3 {
            return Vec::new();
        }
        self.rewind
            .as_ref()
            .and_then(|history| {
                history.cast(
                    &self.engine,
                    u64::from(tick),
                    seat as usize,
                    Vec3::from_slice(direction),
                    range,
                )
            })
            .map_or_else(Vec::new, |(target, d)| vec![target as f32, d])
    }

    /// Executes exactly one tick (single-step debugging).
    pub fn step(&mut self) {
        self.engine.step();
        if let Some(history) = &mut self.rewind {
            history.capture(&self.engine);
        }
    }

    /// Debug only. Advance one tick and return milliseconds in Phase order
    /// followed by the remaining tick work. A dormant tick has only the tail.
    #[cfg(target_arch = "wasm32")]
    pub fn profile_step(&mut self) -> Vec<f64> {
        let mut times = vec![0.; 9];
        let mut last = now_ms();
        self.engine.step_profiled(&mut |phase| {
            let now = now_ms();
            times[phase as usize] += now - last;
            last = now;
        });
        if let Some(history) = &mut self.rewind {
            history.capture(&self.engine);
        }
        times[8] = now_ms() - last;
        times
    }

    /// Changes the simulation frequency in Hz (1–1000). Returns `false` if invalid.
    pub fn set_tick_rate(&mut self, hz: f64) -> bool {
        self.engine.set_tick_rate(hz)
    }

    /// Removes all entities and restarts clock, tick counter and ids.
    pub fn reset(&mut self) {
        self.rewind = None;
        self.engine.reset();
    }

    // --- Export ---------------------------------------------------------

    /// Packs interpolated transforms (stride 10) into the shared buffer and
    /// returns the entity count. Read via `buffer_ptr` / `ids_ptr`.
    pub fn sync(&mut self) -> u32 {
        pack_transforms(&self.engine, &mut self.buffer, &mut self.ids) as u32
    }

    /// Packs interpolated 4×4 matrices (stride 16) into the shared buffer.
    pub fn sync_matrices(&mut self) -> u32 {
        pack_matrices(&self.engine, &mut self.buffer, &mut self.ids) as u32
    }

    /// Matches debug contacts from the latest completed fixed tick.
    pub fn sync_current_matrices(&mut self) -> u32 {
        let transforms = self.engine.world().iter().map(|e| (e.id(), e.transform));
        write_matrices(transforms, &mut self.buffer, &mut self.ids) as u32
    }

    /// Address of the export buffer in WASM memory (valid until the next sync).
    pub fn buffer_ptr(&self) -> *const f32 {
        self.buffer.as_ptr()
    }

    /// Address of the id buffer in WASM memory (valid until the next sync).
    pub fn ids_ptr(&self) -> *const u32 {
        self.ids.as_ptr()
    }

    // --- Replay ---------------------------------------------------------

    /// Starts recording inputs from the current state (see `engine_core::replay`).
    pub fn start_recording(&mut self, meta: &[u8], checkpoint_interval: u32) {
        self.engine
            .start_recording(meta.to_vec(), checkpoint_interval);
    }

    #[wasm_bindgen(getter)]
    pub fn is_recording(&self) -> bool {
        self.engine.is_recording()
    }

    /// Ends the recording and returns the replay bytes (empty if none).
    pub fn stop_recording(&mut self) -> Vec<u8> {
        self.engine
            .stop_recording()
            .map_or_else(Vec::new, |r| r.to_bytes())
    }

    /// Starts a playback from the current state. Returns an empty string on
    /// success, otherwise a readable error.
    pub fn start_playback(&mut self, bytes: &[u8]) -> String {
        match Replay::from_bytes(bytes) {
            Ok(replay) => match self.engine.start_playback(replay) {
                Ok(()) => String::new(),
                Err(e) => e.to_string(),
            },
            Err(e) => e.to_string(),
        }
    }

    pub fn stop_playback(&mut self) {
        self.engine.stop_playback();
    }

    /// `[loaded, active, cursor, length, checkpoints_checked, diverged, divergence_tick]`.
    pub fn playback_status(&self) -> Vec<f64> {
        match self.engine.playback_status() {
            None => vec![0.0; 7],
            Some(s) => vec![
                1.0,
                f64::from(u8::from(s.active)),
                s.cursor as f64,
                s.length as f64,
                s.checkpoints_checked as f64,
                f64::from(u8::from(s.divergence.is_some())),
                s.divergence.map_or(-1.0, |d| d.tick as f64),
            ],
        }
    }

    /// `"tick expected actual"` of the first divergence, empty if none.
    pub fn playback_divergence(&self) -> String {
        self.engine
            .playback_status()
            .and_then(|s| s.divergence)
            .map_or_else(String::new, |d| {
                let label = [
                    "phase",
                    "countdown",
                    "elapsed",
                    "score",
                    "goals",
                    "spawn",
                    "maskLow",
                    "maskHigh",
                ];
                if let Some(i) = d.field {
                    if self.engine.player_count() > 1 {
                        format!(
                            "{} {} {} player{}.{}",
                            d.tick,
                            d.expected,
                            d.actual,
                            d.slot + 1,
                            label[i]
                        )
                    } else {
                        format!("{} {} {} {}", d.tick, d.expected, d.actual, label[i])
                    }
                } else {
                    format!("{} {:016x} {:016x}", d.tick, d.expected, d.actual)
                }
            })
    }

    /// Advance playback in bounded chunks so the UI can yield between calls.
    pub fn advance_playback(&mut self, target: u32) -> u32 {
        let Some(status) = self.engine.playback_status() else {
            return 0;
        };
        let end = (target as usize)
            .min(status.length)
            .min(status.cursor + 120);
        self.engine.align_playback_tick();
        for _ in status.cursor..end {
            self.step();
        }
        status.cursor.max(end) as u32
    }

    /// Runs the remaining playback as fast as possible (benchmarks, tests).
    pub fn run_playback_to_end(&mut self) {
        self.engine.run_playback_to_end();
    }

    /// State hash as 16 hex digits (u64 does not fit a JS number).
    pub fn state_hash(&self) -> String {
        format!("{:016x}", self.engine.state_hash())
    }

    // --- Collision -------------------------------------------------------

    /// Adds a static box (center, half extents, yaw about +Y). Returns the
    /// collider id or `0` for invalid values.
    #[allow(clippy::too_many_arguments)]
    pub fn add_static_box(
        &mut self,
        cx: f32,
        cy: f32,
        cz: f32,
        hx: f32,
        hy: f32,
        hz: f32,
        yaw: f32,
    ) -> u32 {
        self.add_shape(StaticShape::Box {
            center: Vec3::new(cx, cy, cz),
            half: Vec3::new(hx, hy, hz),
            yaw,
        })
    }

    /// Adds a static sphere. Returns the collider id or `0`.
    pub fn add_static_sphere(&mut self, cx: f32, cy: f32, cz: f32, radius: f32) -> u32 {
        self.add_shape(StaticShape::Sphere {
            center: Vec3::new(cx, cy, cz),
            radius,
        })
    }

    /// Adds a box with a full rotation (quaternion `x y z w`, normalised
    /// here). Returns the collider id or `0` (see `last_error`).
    #[allow(clippy::too_many_arguments)]
    pub fn add_static_obb(
        &mut self,
        cx: f32,
        cy: f32,
        cz: f32,
        hx: f32,
        hy: f32,
        hz: f32,
        qx: f32,
        qy: f32,
        qz: f32,
        qw: f32,
    ) -> u32 {
        let rotation = Quat::from_xyzw(qx, qy, qz, qw);
        let shape = StaticShape::OrientedBox {
            center: Vec3::new(cx, cy, cz),
            half: Vec3::new(hx, hy, hz),
            rotation: normalize_quat(rotation),
        };
        self.add_shape(shape)
    }

    /// Radius and half length of the central segment, excluding the caps.
    #[allow(clippy::too_many_arguments)]
    pub fn add_static_capsule(
        &mut self,
        cx: f32,
        cy: f32,
        cz: f32,
        radius: f32,
        segment: f32,
        qx: f32,
        qy: f32,
        qz: f32,
        qw: f32,
    ) -> u32 {
        self.add_shape(StaticShape::Capsule {
            center: Vec3::new(cx, cy, cz),
            radius,
            segment,
            rotation: normalize_quat(Quat::from_xyzw(qx, qy, qz, qw)),
        })
    }

    /// Adds a cylinder (axis = local Y, rotated by the quaternion).
    #[allow(clippy::too_many_arguments)]
    pub fn add_static_cylinder(
        &mut self,
        cx: f32,
        cy: f32,
        cz: f32,
        radius: f32,
        half_height: f32,
        qx: f32,
        qy: f32,
        qz: f32,
        qw: f32,
    ) -> u32 {
        let rotation = Quat::from_xyzw(qx, qy, qz, qw);
        let shape = StaticShape::Cylinder {
            center: Vec3::new(cx, cy, cz),
            radius,
            half_height,
            rotation: normalize_quat(rotation),
        };
        self.add_shape(shape)
    }

    /// Adds a convex hull from world-space points (`x y z` triples).
    pub fn add_static_convex(&mut self, points: &[f32]) -> u32 {
        if !points.len().is_multiple_of(3) {
            self.last_error = ShapeError::SizeMismatch.code().into();
            return 0;
        }
        let pts: Vec<Vec3> = points
            .as_chunks::<3>()
            .0
            .iter()
            .map(|p| Vec3::from_array(*p))
            .collect();
        match ConvexHull::new(&pts) {
            Ok(hull) => self.add_shape(StaticShape::Convex(Arc::new(hull))),
            Err(e) => {
                self.last_error = e.code().into();
                0
            }
        }
    }

    fn add_shape(&mut self, shape: StaticShape) -> u32 {
        match self.engine.try_add_static(shape) {
            Ok(id) => id.to_bits(),
            Err(e) => {
                self.last_error = e.code().into();
                0
            }
        }
    }

    /// Error code of the last rejected collider or terrain (empty if none).
    #[wasm_bindgen(getter)]
    pub fn last_error(&self) -> String {
        self.last_error.clone()
    }

    /// Sets the terrain heightfield (Forma layout: row-major z rows of x
    /// columns, vertex `(i, j)` at `origin + (i, j) * cell`). `holes` is
    /// empty or one byte per cell. Returns `false` on invalid data.
    #[allow(clippy::too_many_arguments)]
    pub fn set_terrain(
        &mut self,
        nx: u32,
        nz: u32,
        cell: f32,
        ox: f32,
        oz: f32,
        heights: &[f32],
        holes: &[u8],
    ) -> bool {
        let holes = (!holes.is_empty()).then(|| holes.to_vec());
        match Heightfield::new(nx, nz, cell, Vec2::new(ox, oz), heights.to_vec(), holes) {
            Ok(t) => {
                self.engine.set_terrain(Some(t));
                true
            }
            Err(e) => {
                self.last_error = e.code().into();
                false
            }
        }
    }

    pub fn clear_terrain(&mut self) {
        self.engine.set_terrain(None);
    }

    #[wasm_bindgen(getter)]
    pub fn has_terrain(&self) -> bool {
        self.engine.statics().terrain().is_some()
    }

    /// Terrain height at (x, z) or `NaN` without terrain / outside it.
    pub fn height_at(&self, x: f32, z: f32) -> f32 {
        self.engine.height_at(x, z).unwrap_or(f32::NAN)
    }

    /// Geometry samples exist even in holes. This mask controls collision.
    pub fn set_ground(
        &mut self,
        solids: &[f32],
        palette: &[f32],
        layers: &[u8],
        roads: &[f32],
    ) -> bool {
        self.engine.set_ground(solids, palette, layers, roads)
    }
    pub fn probe_ground(&self, xyz: &[f32], radius: f32, height: f32) -> Vec<f32> {
        if !xyz.len().is_multiple_of(3) || xyz.len() > 300000 {
            return vec![];
        }
        xyz.as_chunks::<3>()
            .0
            .iter()
            .filter_map(|p| {
                self.engine
                    .probe_ground(Vec3::from_slice(p), radius, height)
            })
            .flatten()
            .collect()
    }
    /// Grid includes half-step samples for edges. Reject the nearest-cell fallback.
    pub fn ground_path(&self, values: &[f32], radius: u8, goal: &[f32]) -> Vec<f32> {
        let width = 4 * usize::from(radius) + 1;
        if radius == 0 || radius > 64 || values.len() != width * width || goal.len() != 2 {
            return vec![];
        }
        let at = |x: f32, z: f32| {
            let i = (x + f32::from(radius)) * 2.;
            let j = (z + f32::from(radius)) * 2.;
            if i < 0. || j < 0. || i >= width as f32 || j >= width as f32 {
                return None;
            }
            let y = values[j.round() as usize * width + i.round() as usize];
            y.is_finite().then_some(Vec3::new(x, y, z))
        };
        let (Some(a), Some(b)) = (at(0., 0.), at(goal[0], goal[1])) else {
            return vec![];
        };
        let grid =
            engine_core::navigation::Navigation::sample(Vec3::ZERO, radius, 1., |p| at(p.x, p.z));
        let path = grid.path(a, Some(b), &[]);
        if path.last() != Some(&b) {
            return vec![];
        }
        path.into_iter().flat_map(|p| p.to_array()).collect()
    }
    pub fn terrain_hole(&self, x: f32, z: f32) -> bool {
        self.engine
            .statics()
            .terrain()
            .is_some_and(|t| t.inside(x, z) && t.is_hole(x, z))
    }

    /// Terrain normal `[x, y, z]` (empty without terrain / outside it).
    pub fn normal_at(&self, x: f32, z: f32) -> Vec<f32> {
        self.engine
            .normal_at(x, z)
            .map_or_else(Vec::new, |n| n.to_array().to_vec())
    }

    /// Triangle edges of the terrain cells within `radius` around (x, z)
    /// as line segments (`x y z x y z`), for debug drawing. Capped at
    /// 64×64 cells.
    pub fn terrain_lines(&self, x: f32, z: f32, radius: f32) -> Vec<f32> {
        let Some(t) = self.engine.statics().terrain() else {
            return Vec::new();
        };
        if !finite(&[x, z, radius]) {
            return Vec::new();
        }
        let (nx, nz, cell, origin) = t.dims();
        let r = (radius / cell).ceil().clamp(1.0, 32.0) as i64;
        let ci = ((x - origin.x) / cell).floor() as i64;
        let cj = ((z - origin.y) / cell).floor() as i64;
        let v = |i: i64, j: i64| {
            let p = Vec2::new(origin.x + i as f32 * cell, origin.y + j as f32 * cell);
            [p.x, t.height_at(p.x, p.y), p.y]
        };
        let mut out = Vec::new();
        for j in (cj - r).max(0)..(cj + r).min(i64::from(nz) - 1) {
            for i in (ci - r).max(0)..(ci + r).min(i64::from(nx) - 1) {
                let (p00, p10, p01, p11) = (v(i, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1));
                for (a, b) in [(p00, p10), (p00, p01), (p00, p11)] {
                    out.extend_from_slice(&a);
                    out.extend_from_slice(&b);
                }
                if i + 2 == i64::from(nx) {
                    out.extend_from_slice(&p10);
                    out.extend_from_slice(&p11);
                }
                if j + 2 == i64::from(nz) {
                    out.extend_from_slice(&p01);
                    out.extend_from_slice(&p11);
                }
            }
        }
        out
    }

    /// Outline segments of all convex hulls (`x y z x y z`), debug only.
    pub fn convex_edges(&self) -> Vec<f32> {
        let mut out = Vec::new();
        for c in self.engine.statics().iter() {
            if let StaticShape::Convex(hull) = &c.shape {
                for (a, b) in hull.edges() {
                    out.extend_from_slice(&a.to_array());
                    out.extend_from_slice(&b.to_array());
                }
            }
        }
        out
    }

    /// Adds many static boxes at once from a flat array with stride 7
    /// (`cx cy cz hx hy hz yaw`). Returns how many were accepted.
    pub fn add_static_boxes(&mut self, data: &[f32]) -> u32 {
        let mut added = 0;
        for b in data.as_chunks::<7>().0 {
            added += u32::from(self.add_static_box(b[0], b[1], b[2], b[3], b[4], b[5], b[6]) != 0);
        }
        added
    }

    pub fn set_shuttle(&mut self, id: u32) -> bool {
        self.engine.set_shuttle(ColliderId::from_bits(id))
    }

    pub fn shuttle_z(&self) -> Option<f32> {
        self.engine.shuttle_z()
    }

    /// Two support heights and normals; NaN height means unsupported.
    pub fn sync_feet(&mut self, lx: f32, lz: f32, rx: f32, rz: f32, y: f32) -> *const f32 {
        for (row, (x, z)) in self
            .feet
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .zip([(lx, lz), (rx, rz)])
        {
            *row = self
                .engine
                .foot_support(Vec3::new(x, y, z))
                .map_or([f32::NAN, 0., 1., 0.], |(p, n)| [p.y, n.x, n.y, n.z]);
        }
        self.feet.as_ptr()
    }

    pub fn move_platform(&mut self, id: u32, x: f32, y: f32, z: f32) -> bool {
        self.engine
            .move_platform(ColliderId::from_bits(id), Vec3::new(x, y, z))
    }

    pub fn remove_static(&mut self, id: u32) -> bool {
        self.engine.remove_static(ColliderId::from_bits(id))
    }

    pub fn set_static_material(&mut self, id: u32, friction: f32, restitution: f32) -> bool {
        self.engine
            .set_static_material(ColliderId::from_bits(id), friction, restitution)
    }

    pub fn clear_statics(&mut self) {
        self.engine.clear_statics();
    }

    #[wasm_bindgen(getter)]
    pub fn static_count(&self) -> u32 {
        self.engine.statics().len() as u32
    }

    /// Contacts resolved during the last tick.
    #[wasm_bindgen(getter)]
    pub fn contacts(&self) -> u32 {
        self.engine.last_contacts()
    }

    /// Gives an entity a sphere collider. `planar` keeps the response in
    /// the XZ plane (vehicles). `radius <= 0` removes the collider.
    pub fn set_collider_sphere(
        &mut self,
        id: u32,
        radius: f32,
        restitution: f32,
        planar: bool,
    ) -> bool {
        if !finite(&[radius, restitution]) {
            return false;
        }
        self.with_entity(id, |e| {
            e.clear_compound();
            e.collider = (radius > 0.0).then(|| Collider {
                restitution: restitution.clamp(0.0, 1.0),
                planar,
                ..Collider::sphere(radius)
            });
        })
    }

    /// Sets the vertical band of an entity's planar collider (see
    /// `engine_core::PlanarSpan`): obstacles up to `step` above the base
    /// (`y - base`) are driven over, those starting at `height` pass
    /// overhead. `step < 0` clears it. Returns `false` without a planar
    /// collider or for invalid values.
    pub fn set_collider_span(&mut self, id: u32, base: f32, step: f32, height: f32) -> bool {
        let span = PlanarSpan { base, step, height };
        if step >= 0.0 && !span.is_valid() {
            return false;
        }
        let mut ok = false;
        self.with_entity(id, |e| {
            if let Some(c) = e.collider.as_mut().filter(|c| c.planar) {
                c.span = (step >= 0.0).then_some(span);
                ok = true;
            }
        });
        ok
    }

    // --- Dynamic physics -----------------------------------------------

    /// Makes an entity a rigid body. `kind`: 0 dynamic, 1 kinematic,
    /// 2 static. Needs a collider for contacts. Returns `false` for
    /// unknown ids or invalid values (dynamic bodies need `mass > 0`).
    #[allow(clippy::too_many_arguments)]
    pub fn set_body(
        &mut self,
        id: u32,
        kind: u32,
        mass: f32,
        friction: f32,
        restitution: f32,
        gravity_scale: f32,
        damping: f32,
    ) -> bool {
        let kind = match kind {
            0 => BodyKind::Dynamic,
            1 => BodyKind::Kinematic,
            2 => BodyKind::Static,
            _ => return false,
        };
        let body = Body {
            kind,
            mass,
            friction,
            restitution,
            gravity_scale,
            damping,
            ..Body::dynamic(1.0)
        };
        if !body.is_valid() {
            return false;
        }
        self.with_entity(id, |e| {
            let keep = e.body.map(|b| (b.layer, b.mask, b.trigger));
            e.body = Some(match keep {
                Some((layer, mask, trigger)) => Body {
                    layer,
                    mask,
                    trigger,
                    ..body
                },
                None => body,
            });
        })
    }

    /// Collision layer, mask and trigger flag of a body.
    pub fn set_body_filter(&mut self, id: u32, layer: u32, mask: u32, trigger: bool) -> bool {
        let mut ok = false;
        self.with_entity(id, |e| {
            if let Some(b) = e.body.as_mut() {
                b.layer = layer;
                b.mask = mask;
                b.trigger = trigger;
                ok = true;
            }
        });
        ok
    }

    pub fn clear_body(&mut self, id: u32) -> bool {
        self.with_entity(id, |e| e.body = None)
    }

    /// Each row is [id, x, y, z, pointX, pointY, pointZ] in world space.
    pub fn apply_loads(&mut self, rows: &[f32], force: bool) -> u32 {
        let (loads, rest) = rows.as_chunks::<7>();
        if !rest.is_empty() {
            return 0;
        }
        let mut applied = 0;
        for row in loads {
            if !finite(row) || row[0] < 1. || row[0].fract() != 0. || row[0] > 16777215. {
                continue;
            }
            let id = EntityId::from_bits(row[0] as u32);
            let v = Vec3::from_slice(&row[1..4]);
            let point = Vec3::from_slice(&row[4..]);
            let ok = if force {
                self.engine.apply_force_at(id, v, point)
            } else {
                self.engine.apply_impulse_at(id, v, point)
            };
            applied += u32::from(ok);
        }
        applied
    }

    /// Radial impulse around a world position. Returns the number of bodies pushed.
    pub fn radial_impulse(&mut self, x: f32, y: f32, z: f32, radius: f32, strength: f32) -> u32 {
        self.engine
            .radial_impulse(Vec3::new(x, y, z), radius, strength)
    }

    /// Adds an impulse (N·s) to a dynamic body.
    pub fn configure_grip(&mut self, actor: u32, ids: &[u32]) -> bool {
        ids.len() <= 64
            && self.engine.configure_grip(
                EntityId::from_bits(actor),
                &ids.iter()
                    .copied()
                    .map(EntityId::from_bits)
                    .collect::<Vec<_>>(),
            )
    }
    pub fn carried(&self) -> u32 {
        self.engine.carried().map_or(0, EntityId::to_bits)
    }
    pub fn apply_impulse(&mut self, id: u32, x: f32, y: f32, z: f32) -> bool {
        self.engine
            .apply_impulse(EntityId::from_bits(id), Vec3::new(x, y, z))
    }

    pub fn set_motion_options(&mut self, slopes: bool, sleep: bool) {
        self.engine.set_motion_options(slopes, sleep);
    }
    pub fn sleeping_count(&self) -> usize {
        self.engine.sleeping_count()
    }

    pub fn set_gravity(&mut self, x: f32, y: f32, z: f32) -> bool {
        if !finite(&[x, y, z]) {
            return false;
        }
        let cfg = engine_core::PhysicsConfig {
            gravity: Vec3::new(x, y, z),
            ..*self.engine.physics_config()
        };
        self.engine.set_physics_config(cfg);
        true
    }

    /// Packs the collision events of the last tick (stride
    /// [`EVENT_STRIDE`]), read via `events_ptr`. Returns the count.
    pub fn sync_events(&mut self) -> u32 {
        self.events.clear();
        for ev in self.engine.collision_events() {
            self.events.extend_from_slice(&[
                ev.kind as u32 as f32,
                ev.a.to_bits() as f32,
                ev.b.to_bits() as f32,
                ev.impulse,
                ev.normal.x,
                ev.normal.y,
                ev.normal.z,
                0.0,
            ]);
        }
        self.engine.collision_events().len() as u32
    }

    /// 0 standard, 1 minimum, 2 arithmetic mean, 3 maximum.
    pub fn set_material_rules(&mut self, friction: u32, bounce: u32) -> bool {
        use engine_core::collision::Combine::*;
        let rules = [Standard, Minimum, Mean, Maximum];
        let (Some(&f), Some(&b)) = (rules.get(friction as usize), rules.get(bounce as usize))
        else {
            return false;
        };
        let mut cfg = *self.engine.physics_config();
        cfg.combine = [f, b];
        self.engine.set_physics_config(cfg);
        true
    }

    /// Local anchors (6), kind-specific parameters (5), break force (1).
    pub fn add_joint(&mut self, a: u32, b: u32, kind: u32, data: &[f32]) -> u32 {
        use engine_core::physics::joints::{Joint, JointKind};
        if data.len() != 12 || !finite(data) {
            return 0;
        }
        let kind = match kind {
            0 => JointKind::Fixed,
            1 => JointKind::Hinge {
                axis: Vec3::from_slice(&data[6..]),
                min: data[9],
                max: data[10],
            },
            2 => JointKind::Spring {
                rest: data[6],
                stiffness: data[7],
                damping: data[8],
            },
            3 => JointKind::Distance { length: data[6] },
            4 => JointKind::Rope { max: data[6] },
            _ => return 0,
        };
        self.engine
            .add_joint(Joint {
                a: EntityId::from_bits(a),
                b: EntityId::from_bits(b),
                kind,
                local_a: Vec3::from_slice(data),
                local_b: Vec3::from_slice(&data[3..]),
                break_force: data[11],
            })
            .unwrap_or(0)
    }
    pub fn remove_joint(&mut self, id: u32) -> bool {
        self.engine.remove_joint(id)
    }
    /// 18 floats: id, kind, broken, threshold, A xyz, B xyz, axis xyz, angle, reaction xyz, length.
    pub fn sync_joints(&mut self) -> u32 {
        let out = &mut self.joint_data;
        out.clear();
        for s in self.engine.joints() {
            out.extend([
                s.id as f32,
                s.joint.kind.packet()[0],
                s.broken as u8 as f32,
                s.joint.break_force,
            ]);
            out.extend(s.from.to_array());
            out.extend(s.to.to_array());
            out.extend(s.axis.to_array());
            out.push(s.angle);
            out.extend(s.force.to_array());
            out.push(s.from.distance(s.to));
        }
        self.engine.joints().len() as u32
    }
    /// Fourteen words per request. Keep IDs and masks as integers even above 2^24.
    pub fn query_batch(&mut self, input: &[u32]) -> u32 {
        use engine_core::collision::queries::{Probe, Query};
        let out = &mut self.query_data;
        out.clear();
        let (requests, tail) = input.as_chunks::<14>();
        if !tail.is_empty() {
            self.query_stats = Default::default();
            return 0;
        }
        let decoded = requests.iter().map(|w| {
            let f = |i: usize| f32::from_bits(w[i]);
            let v = |i| Vec3::new(f(i), f(i + 1), f(i + 2));
            let probe = match w[0] {
                0 => Probe::Ray,
                1 => Probe::Sphere(f(8)),
                2 => Probe::Box(v(8)),
                _ => return None,
            };
            Some(Query {
                probe,
                origin: v(1),
                direction: v(4),
                range: f(7),
                layers: w[11],
                triggers: w[12] != 0,
                exclude_entity: w[13],
            })
        });
        self.query_stats = self.engine.query_batch(
            &mut self.query_grid,
            decoded,
            &mut self.query_hits,
            |index, hits| {
                for h in hits {
                    out.extend([
                        index as u32,
                        h.id,
                        h.entity as u32 | ((h.trigger as u32) << 1),
                        h.part as u32,
                        h.distance.to_bits(),
                    ]);
                    out.extend(h.point.to_array().map(f32::to_bits));
                    out.extend(h.normal.to_array().map(f32::to_bits));
                }
            },
        );
        (out.len() / 11) as u32
    }

    /// Optional diagnostics for the last batch, excluding static geometry.
    pub fn query_stats(&self) -> Vec<f64> {
        let s = self.query_stats;
        vec![
            s.indexed as f64,
            s.scanned as f64,
            s.candidates as f64,
            s.casts as f64,
        ]
    }
    pub fn query_ptr(&self) -> *const u32 {
        self.query_data.as_ptr()
    }

    pub fn joints_ptr(&self) -> *const f32 {
        self.joint_data.as_ptr()
    }

    pub fn trace_contacts(&mut self, on: bool) {
        self.engine.trace_contacts(on);
    }
    /// Nine floats per contact: estimated anchor, normal, solved impulse.
    pub fn sync_contacts(&mut self) -> u32 {
        self.contacts.clear();
        let samples = self.engine.contact_samples();
        for c in samples {
            self.contacts.extend(c.point.to_array());
            self.contacts.extend(c.normal.to_array());
            self.contacts.extend(c.impulse.to_array());
        }
        samples.len() as u32
    }
    pub fn contacts_ptr(&self) -> *const f32 {
        self.contacts.as_ptr()
    }

    /// Setup only. Records are local center, half extents and relative mass.
    /// Returns the local centre of mass or an empty array on failure.
    pub fn fit_boxes(&mut self, id: u32, data: &[f32]) -> Vec<f32> {
        if data.len() > 16 * 7 || !data.len().is_multiple_of(7) {
            return vec![];
        }
        let boxes: Vec<_> = data
            .as_chunks::<7>()
            .0
            .iter()
            .map(|p| engine_core::physics::BoxPart {
                center: Vec3::from_slice(p),
                half: Vec3::from_slice(&p[3..]),
                weight: p[6],
            })
            .collect();
        self.engine
            .world_mut()
            .get_mut(EntityId::from_bits(id))
            .and_then(|e| e.fit_boxes(&boxes))
            .map_or_else(Vec::new, |v| v.to_array().to_vec())
    }

    pub fn events_ptr(&self) -> *const f32 {
        self.events.as_ptr()
    }

    pub fn set_breakable(&mut self, id: u32, limit: f32) -> bool {
        self.engine.set_breakable(EntityId::from_bits(id), limit)
    }

    /// Append-only until reset. Each row is source, tick, impulse and eight IDs.
    pub fn sync_breaks(&mut self, seen: u32) -> u32 {
        self.breaks.clear();
        for event in self.engine.fractures().iter().skip(seen as usize) {
            self.breaks.extend_from_slice(&[
                event.source.to_bits() as f32,
                event.tick as f32,
                event.impulse,
            ]);
            self.breaks
                .extend(event.pieces.map(|id| id.to_bits() as f32));
        }
        (self.breaks.len() / 11) as u32
    }

    pub fn breaks_ptr(&self) -> *const f32 {
        self.breaks.as_ptr()
    }

    pub fn add_observer(&mut self, id: u32, eye_height: f32, range: f32, fov_degrees: f32) -> bool {
        self.engine
            .add_observer(EntityId::from_bits(id), eye_height, range, fov_degrees)
    }

    /// One row per observer, 18 scalars plus optional XZ pairs for 49 fan rays.
    pub fn sync_perception(&mut self, debug: bool) -> u32 {
        let out = &mut self.perception;
        out.clear();
        for o in self.engine.observers() {
            out.extend_from_slice(&[
                o.id.to_bits() as f32,
                o.attention() as u8 as f32,
                o.eye.x,
                o.eye.y,
                o.eye.z,
                o.yaw,
            ]);
            out.push(o.seen.map_or(0., |s| s.target.to_bits() as f32));
            out.extend_from_slice(&o.seen.map_or(Vec3::ZERO, |s| s.position).to_array());
            out.push(o.seen_left);
            out.push(o.heard.map_or(0., |n| n.kind as u8 as f32));
            out.extend_from_slice(&o.heard.map_or(Vec3::ZERO, |n| n.position).to_array());
            out.extend_from_slice(&[o.heard_left, o.heard.map_or(0., |n| n.radius), o.range]);
            if debug {
                for p in o.fan(&self.engine, 48) {
                    out.extend_from_slice(&[p.x, p.z]);
                }
            }
        }
        self.engine.observers().len() as u32
    }

    pub fn perception_ptr(&self) -> *const f32 {
        self.perception.as_ptr()
    }

    /// Setup rows contain guard ID and the far endpoint in XZ.
    pub fn start_patrol(&mut self, player: u32, x: f32, z: f32, posts: &[f32]) -> bool {
        let (rows, tail) = posts.as_chunks::<3>();
        if !tail.is_empty()
            || rows.len() > 16
            || !finite(posts)
            || rows.iter().any(|r| r[0] < 1. || r[0].fract() != 0.)
        {
            return false;
        }
        let guards: Vec<_> = rows
            .iter()
            .map(|r| (EntityId::from_bits(r[0] as u32), Vec3::new(r[1], 0., r[2])))
            .collect();
        self.engine
            .start_patrol(EntityId::from_bits(player), Vec3::new(x, 0., z), &guards)
    }

    /// Header: exit XZ, detected, finished. Rows: ID, task, goal XZ, sender.
    pub fn sync_patrol(&mut self, debug: Option<bool>) -> u32 {
        let out = &mut self.patrol;
        out.clear();
        let Some(team) = self.engine.patrol() else {
            return 0;
        };
        out.extend_from_slice(&[
            team.exit.x,
            team.exit.z,
            team.detected as u8 as f32,
            team.finished as u8 as f32,
        ]);
        for g in &team.guards {
            out.extend_from_slice(&[
                g.id.to_bits() as f32,
                g.task as u8 as f32,
                g.goal.x,
                g.goal.z,
                g.reported_by.map_or(0., |id| id.to_bits() as f32),
            ]);
        }
        if debug.unwrap_or(false) {
            let at = out.len();
            out.push(0.);
            for (p, blocked) in team.cells() {
                out.extend([p.x, p.z, blocked as u8 as f32]);
            }
            out[at] = ((out.len() - at - 1) / 3) as f32;
            for g in &team.guards {
                out.extend([
                    g.plans as f32,
                    g.recoveries as f32,
                    g.partial as u8 as f32,
                    g.remaining().len() as f32,
                ]);
                for p in g.remaining() {
                    out.extend([p.x, p.z]);
                }
            }
        }
        team.guards.len() as u32
    }
    pub fn patrol_len(&self) -> usize {
        self.patrol.len()
    }
    pub fn patrol_ptr(&self) -> *const f32 {
        self.patrol.as_ptr()
    }

    /// Body pairs tested in the narrow phase during the last tick.
    #[wasm_bindgen(getter)]
    pub fn pair_candidates(&self) -> u32 {
        self.engine.pair_candidates()
    }

    /// Gives an entity an axis-aligned box collider (half extents).
    pub fn set_collider_aabb(
        &mut self,
        id: u32,
        hx: f32,
        hy: f32,
        hz: f32,
        restitution: f32,
        planar: bool,
    ) -> bool {
        if !finite(&[hx, hy, hz, restitution]) || hx <= 0.0 || hy <= 0.0 || hz <= 0.0 {
            return false;
        }
        self.with_entity(id, |e| {
            e.clear_compound();
            e.collider = Some(Collider {
                restitution: restitution.clamp(0.0, 1.0),
                planar,
                ..Collider::aabb(Vec3::new(hx, hy, hz))
            });
        })
    }

    /// Oriented half extents and initial quaternion [hx,hy,hz,x,y,z,w].
    pub fn set_collider_obb(&mut self, id: u32, data: &[f32]) -> bool {
        if data.len() != 7 || !finite(data) || data[..3].iter().any(|&v| v <= 0.) {
            return false;
        }
        let q = Quat::from_slice(&data[3..]);
        if q.length_squared() < 1e-10 || !q.length_squared().is_finite() {
            return false;
        }
        let rotation = q.normalize();
        let half = Vec3::from_slice(data);
        self.with_entity(id, |e| {
            e.teleport(Transform {
                rotation,
                ..e.transform
            });
            // Fitting bodywork must preserve span and restitution, including parked cars.
            let base = e
                .collider
                .filter(|c| c.planar && (e.vehicle.is_some() || c.span.is_some()))
                .unwrap_or_else(|| Collider::aabb(half));
            e.clear_compound();
            e.collider = Some(Collider {
                shape: Shape::Obb { half, rotation },
                ..base
            });
        })
    }

    /// Packs all static colliders (stride [`STATIC_STRIDE`]) for debug
    /// drawing; read via `statics_ptr`. Returns the count.
    pub fn sync_statics(&mut self) -> u32 {
        self.statics.clear();
        for c in self.engine.statics().iter() {
            let id = c.id.to_bits() as f32;
            let (kind, center, abc, q) = match &c.shape {
                StaticShape::Sphere { center, radius } => {
                    (0.0, *center, Vec3::splat(*radius), Quat::IDENTITY)
                }
                StaticShape::Box { center, half, yaw } => {
                    (1.0, *center, *half, Quat::from_rotation_y(*yaw))
                }
                StaticShape::OrientedBox {
                    center,
                    half,
                    rotation,
                } => (2.0, *center, *half, *rotation),
                StaticShape::Cylinder {
                    center,
                    radius,
                    half_height,
                    rotation,
                } => (
                    3.0,
                    *center,
                    Vec3::new(*radius, *half_height, *radius),
                    *rotation,
                ),
                StaticShape::Capsule {
                    center,
                    radius,
                    segment,
                    rotation,
                } => (
                    5.0,
                    *center,
                    Vec3::new(*radius, *segment, *radius),
                    *rotation,
                ),
                StaticShape::Convex(hull) => (
                    4.0,
                    hull.bounds().center(),
                    hull.bounds().half(),
                    Quat::IDENTITY,
                ),
            };
            self.statics.extend_from_slice(&[
                id, kind, center.x, center.y, center.z, abc.x, abc.y, abc.z, q.x, q.y, q.z, q.w,
            ]);
        }
        self.engine.statics().len() as u32
    }

    pub fn statics_ptr(&self) -> *const f32 {
        self.statics.as_ptr()
    }

    /// Raycast against static colliders. Returns `[id, distance, x, y, z]`
    /// or an empty array without a hit.
    #[allow(clippy::too_many_arguments)]
    pub fn raycast(
        &self,
        ox: f32,
        oy: f32,
        oz: f32,
        dx: f32,
        dy: f32,
        dz: f32,
        max_distance: f32,
    ) -> Vec<f32> {
        if !finite(&[ox, oy, oz, dx, dy, dz, max_distance]) {
            return Vec::new();
        }
        self.engine
            .statics()
            .raycast(Vec3::new(ox, oy, oz), Vec3::new(dx, dy, dz), max_distance)
            .map_or_else(Vec::new, |h| {
                vec![
                    h.id.to_bits() as f32,
                    h.distance,
                    h.point.x,
                    h.point.y,
                    h.point.z,
                ]
            })
    }

    /// Ids of static colliders overlapping a sphere (bounded by `max`).
    pub fn query_sphere(&self, x: f32, y: f32, z: f32, radius: f32, max: u32) -> Vec<u32> {
        if !finite(&[x, y, z, radius]) {
            return Vec::new();
        }
        self.engine
            .statics()
            .query_sphere(Vec3::new(x, y, z), radius)
            .take(max as usize)
            .map(ColliderId::to_bits)
            .collect()
    }

    #[wasm_bindgen(getter)]
    pub fn tick(&self) -> f64 {
        self.engine.tick() as f64
    }

    #[wasm_bindgen(getter)]
    pub fn sim_time(&self) -> f64 {
        self.engine.sim_time()
    }

    #[wasm_bindgen(getter)]
    pub fn entity_count(&self) -> u32 {
        self.engine.world().len() as u32
    }

    #[wasm_bindgen(getter)]
    pub fn tick_rate(&self) -> f64 {
        1.0 / self.engine.config().fixed_dt
    }

    #[wasm_bindgen(getter)]
    pub fn alpha(&self) -> f32 {
        self.engine.alpha()
    }
}

impl WasmEngine {
    fn with_entity<R: Into<Applied>>(&mut self, id: u32, f: impl FnOnce(&mut Entity) -> R) -> bool {
        self.engine
            .world_mut()
            .get_mut(EntityId::from_bits(id))
            .is_some_and(|entity| f(entity).into().0)
    }

    fn with_vehicle(&mut self, id: u32, f: impl FnOnce(&mut engine_core::Vehicle)) -> bool {
        self.with_entity(id, |e| e.vehicle.as_mut().map(f).is_some())
    }
}

/// Lets entity closures return `()` (always ok) or `bool`.
struct Applied(bool);

impl From<()> for Applied {
    fn from(_: ()) -> Self {
        Applied(true)
    }
}

impl From<bool> for Applied {
    fn from(value: bool) -> Self {
        Applied(value)
    }
}

#[cfg(test)]
mod regression;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn statics_roundtrip_and_vehicle_collision() {
        let mut e = WasmEngine::new(0.0, 60.0);
        assert_ne!(e.add_static_box(0.0, 1.0, 20.0, 10.0, 1.0, 0.5, 0.0), 0);
        assert_ne!(e.add_static_sphere(30.0, 0.0, 0.0, 2.0), 0);
        assert_eq!(e.add_static_sphere(0.0, 0.0, 0.0, -1.0), 0);
        assert_eq!(
            e.add_static_boxes(&[
                0.0,
                0.0,
                -50.0,
                1.0,
                1.0,
                1.0,
                0.3,
                f32::NAN,
                0.0,
                0.0,
                1.0,
                1.0,
                1.0,
                0.0
            ]),
            1
        );
        assert_eq!(e.sync_statics(), 3);
        assert_eq!(e.statics.len(), 3 * STATIC_STRIDE);
        let car = e.spawn_vehicle(0.0, 0.5, 0.0, 0.0);
        assert!(e.set_collider_sphere(car, 1.2, 0.2, true));
        e.set_input(0.0, 1.0, 0);
        let mut touched = false;
        for _ in 0..300 {
            e.step();
            touched |= e.contacts() > 0;
        }
        assert!(touched);
        assert!(e.entity_info(car)[2] < 19.5);
        let hit = e.raycast(0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 100.0);
        assert_eq!(hit.len(), 5);
        assert!((hit[1] - 19.5).abs() < 1e-3);
        assert_eq!(e.query_sphere(30.0, 0.0, 0.0, 1.0, 8).len(), 1);
        e.clear_statics();
        assert_eq!(e.static_count(), 0);
    }

    #[test]
    fn pack_writes_stride_floats_per_entity() {
        let mut bridge = WasmEngine::new(0.0, 60.0);
        let a = bridge.spawn(1.0, 2.0, 3.0, 0.5);
        let b = bridge.spawn(-1.0, 0.0, 0.0, 2.0);
        assert_eq!(bridge.sync(), 2);
        assert_eq!(bridge.ids, vec![a, b]);
        assert_eq!(bridge.buffer.len(), 2 * TRANSFORM_STRIDE);
        assert_eq!(
            &bridge.buffer[..TRANSFORM_STRIDE],
            &[1.0, 2.0, 3.0, 0.0, 0.0, 0.0, 1.0, 0.5, 0.5, 0.5]
        );
        assert_eq!(bridge.buffer[TRANSFORM_STRIDE], -1.0);
    }

    #[test]
    fn matrices_are_column_major() {
        let mut bridge = WasmEngine::new(0.0, 60.0);
        bridge.spawn(1.0, 2.0, 3.0, 2.0);
        assert_eq!(bridge.sync_matrices(), 1);
        assert_eq!(bridge.buffer.len(), MATRIX_STRIDE);
        assert_eq!(bridge.buffer[0], 2.0); // scale x on the diagonal
        assert_eq!(&bridge.buffer[12..15], &[1.0, 2.0, 3.0]); // translation in column 3
        assert_eq!(bridge.buffer[15], 1.0);
    }

    #[test]
    fn sync_reuses_buffers() {
        let mut bridge = WasmEngine::new(0.0, 60.0);
        bridge.spawn_swarm(64, 1, 10.0);
        bridge.sync_matrices();
        let ptr = bridge.buffer_ptr();
        for _ in 0..10 {
            bridge.update(1.0 / 60.0);
            bridge.sync_matrices();
            bridge.sync();
        }
        assert_eq!(bridge.buffer_ptr(), ptr, "steady state must not reallocate");
    }

    #[test]
    fn invalid_arguments_are_rejected() {
        let mut bridge = WasmEngine::new(10.0, 60.0);
        assert_eq!(bridge.spawn(f32::NAN, 0.0, 0.0, 1.0), 0);
        let id = bridge.spawn(0.0, 0.0, 0.0, 1.0);
        assert!(bridge.set_velocity(id, 1.0, 0.0, 0.0));
        assert!(!bridge.set_velocity(id, f32::INFINITY, 0.0, 0.0));
        assert!(bridge.set_angular_velocity(id, 0.0, 1.0, 0.0));
        assert!(bridge.set_player(id, 3.0));
        assert!(!bridge.set_velocity(0, 1.0, 0.0, 0.0));
        assert_eq!(bridge.entity_info(id).len(), 19);
        assert!(bridge.despawn(id));
        assert!(!bridge.set_player(id, 3.0));
        assert!(bridge.entity_info(id).is_empty());
        assert_eq!(bridge.entity_count(), 0);
    }

    #[test]
    fn player_moves_through_bridge() {
        let mut bridge = WasmEngine::new(10.0, 60.0);
        let id = bridge.spawn(0.0, 0.5, 0.0, 1.0);
        bridge.set_player(id, 6.0);
        bridge.set_input(1.0, 0.0, 0);
        // Two ticks: the interpolated output lies between tick 1 and tick 2.
        assert_eq!(bridge.update(2.5 / 60.0), 2);
        bridge.sync();
        assert!(bridge.buffer[0] > 0.0);
        assert_eq!(bridge.tick(), 2.0);
    }

    #[test]
    fn swarm_is_seeded() {
        let run = |seed| {
            let mut bridge = WasmEngine::new(20.0, 60.0);
            assert_eq!(bridge.spawn_swarm(100, seed, 20.0), 1);
            for _ in 0..120 {
                bridge.step();
            }
            bridge.state_hash()
        };
        assert_eq!(run(5), run(5));
        assert_ne!(run(5), run(6));
    }

    #[test]
    fn vehicle_api() {
        let mut bridge = WasmEngine::new(0.0, 60.0);
        let id = bridge.spawn_vehicle(0.0, 0.5, 0.0, 0.0);
        let cube = bridge.spawn(5.0, 0.5, 0.0, 1.0);
        assert_eq!(
            vehicle_param_names().split(',').count(),
            bridge.vehicle_params(id).len()
        );
        assert!(bridge.vehicle_params(cube).is_empty());
        assert!(!bridge.vehicle_telemetry(cube));

        let mut params = WasmEngine::default_vehicle_params();
        params[0] = 50.0;
        assert!(bridge.set_vehicle_params(id, &params));
        assert_eq!(bridge.vehicle_params(id)[0], 50.0);
        assert!(!bridge.set_vehicle_params(id, &params[..3]));
        assert!(!bridge.set_vehicle_params(cube, &params));

        bridge.set_input(0.0, 1.0, 0);
        for _ in 0..60 {
            bridge.step();
        }
        assert!(bridge.vehicle_telemetry(id));
        assert!(bridge.telemetry[0] > 5.0 && bridge.telemetry[8] > 2.0);

        assert!(bridge.reset_vehicle(id, 1.0, 0.5, 2.0, 0.5));
        assert!(!bridge.reset_vehicle(cube, 0.0, 0.0, 0.0, 0.0));
        assert!(bridge.vehicle_telemetry(id));
        assert_eq!(bridge.telemetry[0], 0.0);
        assert_eq!((bridge.telemetry[7], bridge.telemetry[8]), (1.0, 2.0));
        assert_eq!(bridge.vehicle_params(id)[0], 50.0, "reset keeps params");
    }

    #[test]
    fn replay_through_bridge() {
        let setup = || {
            let mut b = WasmEngine::new(0.0, 60.0);
            let car = b.spawn_vehicle(0.0, 0.5, 0.0, 0.0);
            (b, car)
        };
        let (mut a, _) = setup();
        a.start_recording(b"{}", 15);
        assert!(a.is_recording());
        for i in 0..120 {
            a.set_input(if i < 60 { 0.0 } else { 1.0 }, 1.0, 0);
            a.step();
        }
        let bytes = a.stop_recording();
        assert!(replay_summary(&bytes).contains(r#""ticks":120"#));
        assert_eq!(replay_meta(&bytes), Some(b"{}".to_vec()));
        assert!(replay_summary(b"bad").contains(r#""ok":false"#));

        let (mut b, car) = setup();
        assert_eq!(b.start_playback(&bytes), "");
        b.update(0.001);
        assert!(b.alpha() > 0.0);
        assert_eq!(b.advance_playback(53), 53);
        assert_eq!(b.alpha(), 0.0);
        assert_eq!(b.advance_playback(20), 53);
        let (mut linear, _) = setup();
        assert_eq!(linear.start_playback(&bytes), "");
        for _ in 0..53 {
            linear.step();
        }
        assert_eq!(b.state_hash(), linear.state_hash());
        assert_eq!(b.advance_playback(999), 120);
        b.run_playback_to_end();
        let status = b.playback_status();
        assert_eq!(&status[..6], &[1.0, 0.0, 120.0, 120.0, 8.0, 0.0]);
        assert_eq!(b.state_hash(), a.state_hash());
        assert!(b.playback_divergence().is_empty());

        let (mut c, _) = setup();
        c.spawn(1.0, 0.0, 0.0, 1.0);
        assert!(c.start_playback(&bytes).contains("does not match"));
        assert!(!c.start_playback(b"RPLY").is_empty());
        let _ = car;
    }

    #[test]
    fn tick_rate_and_reset() {
        let mut bridge = WasmEngine::new(10.0, 30.0);
        assert!((bridge.tick_rate() - 30.0).abs() < 1e-9);
        assert_eq!(bridge.update(1.0 / 30.0), 1);
        assert!(bridge.set_tick_rate(120.0));
        bridge.spawn(0.0, 0.0, 0.0, 1.0);
        bridge.reset();
        assert_eq!(bridge.entity_count(), 0);
        assert_eq!(bridge.tick(), 0.0);
        assert_eq!(bridge.sync(), 0);
    }

    #[test]
    fn rotated_shapes_terrain_and_errors() {
        let mut e = WasmEngine::new(0.0, 60.0);
        let q = Quat::from_rotation_x(0.3);
        assert_ne!(
            e.add_static_obb(0.0, 0.0, 0.0, 1.0, 1.0, 1.0, q.x, q.y, q.z, q.w),
            0
        );
        assert_ne!(
            e.add_static_cylinder(5.0, 1.0, 0.0, 1.0, 1.0, 0.0, 0.0, 0.0, 1.0),
            0
        );
        let wedge = [
            0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 1.0, 1.0,
            0.0,
        ];
        assert_ne!(e.add_static_convex(&wedge), 0);
        assert_eq!(e.add_static_convex(&wedge[..12]), 0);
        assert_eq!(e.last_error(), "COLLIDER_DEGENERATE");
        assert_eq!(
            e.add_static_cylinder(0.0, 0.0, 0.0, -1.0, 1.0, 0.0, 0.0, 0.0, 1.0),
            0
        );
        assert_eq!(e.last_error(), "COLLIDER_INVALID_SIZE");
        assert_eq!(e.sync_statics(), 3);
        assert_eq!(e.statics[STATIC_STRIDE + 1], 3.0);
        assert_eq!(e.convex_edges().len() % 6, 0);
        assert!(!e.convex_edges().is_empty());
        assert!(e.height_at(0.0, 0.0).is_nan());
        assert!(!e.set_terrain(2, 2, 1.0, 0.0, 0.0, &[0.0; 3], &[]));
        assert_eq!(e.last_error(), "COLLIDER_SIZE_MISMATCH");
        assert!(e.set_terrain(3, 3, 10.0, -10.0, -10.0, &[2.0; 9], &[]));
        assert!(e.has_terrain());
        assert_eq!(e.height_at(1.0, 1.0), 2.0);
        assert_eq!(e.normal_at(1.0, 1.0), vec![0.0, 1.0, 0.0]);
        assert_eq!(e.terrain_lines(0.0, 0.0, 10.0).len(), (4 * 3 + 2 + 2) * 6);
        let hit = e.raycast(1.0, 10.0, 1.0, 0.0, -1.0, 0.0, 100.0);
        assert_eq!(hit[0], ColliderId::TERRAIN.to_bits() as f32);
        assert_eq!(hit[1], 8.0);
        e.clear_terrain();
        assert!(!e.has_terrain());
    }

    #[test]
    fn bodies_events_and_impulses() {
        let mut e = WasmEngine::new(0.0, 60.0);
        assert!(e.set_gravity(0.0, 0.0, 0.0));
        let a = e.spawn(-2.0, 0.0, 0.0, 1.0);
        let b = e.spawn(2.0, 0.0, 0.0, 1.0);
        for id in [a, b] {
            assert!(e.set_collider_sphere(id, 0.5, 0.0, false));
            assert!(e.set_body(id, 0, 1.0, 0.0, 1.0, 1.0, 0.0));
        }
        assert!(!e.set_body(a, 0, 0.0, 0.0, 1.0, 1.0, 0.0));
        assert!(!e.set_body(a, 7, 1.0, 0.0, 1.0, 1.0, 0.0));
        assert!(e.set_body_filter(a, 1, u32::MAX, false));
        assert!(e.apply_impulse(a, 5.0, 0.0, 0.0));
        let mut begin = 0;
        for _ in 0..60 {
            e.step();
            let n = e.sync_events() as usize;
            for k in 0..n {
                if e.events[k * EVENT_STRIDE] == 0.0 {
                    begin += 1;
                    assert!(e.events[k * EVENT_STRIDE + 3] > 0.0);
                }
            }
        }
        assert_eq!(begin, 1);
        assert!(e.entity_info(b)[0] > 2.0);
    }

    #[test]
    fn character_spawn_state_config_and_respawn() {
        let mut w = WasmEngine::new(0.0, 60.0);
        w.add_static_box(0.0, -0.5, 0.0, 20.0, 0.5, 20.0, 0.0);
        assert_eq!(w.spawn_character(0.0, 0.0, 0.0, 0.0, &[1.0]), 0);
        assert_eq!(w.last_error(), "CHARACTER_INVALID");
        let id = w.spawn_character(0.0, 1.0, 0.0, 0.0, &[]);
        assert_ne!(id, 0);
        assert_eq!(w.entity_info(id)[18] as u8 & 32, 32);
        assert_eq!(
            character_param_names().split(',').count(),
            w.character_config(id).len()
        );
        w.set_input(0.0, 1.0, 1 << 2);
        for _ in 0..60 {
            w.step();
        }
        let s = w.character_state(id);
        assert_eq!(s[9] as u8 & 1, 1, "grounded");
        assert!((s[2] + 7.0).abs() < 1e-3, "running −Z: {s:?}");
        let mut cfg = w.character_config(id);
        cfg[4] = 9.0;
        assert!(w.set_character_config(id, &cfg));
        cfg[0] = -1.0;
        assert!(!w.set_character_config(id, &cfg));
        assert!(w.set_character_spawn(id, 3.0, 2.0, 1.0, 0.5));
        assert!(w.respawn_character(id));
        assert_eq!(&w.entity_info(id)[..3], &[3.0, 2.0, 1.0]);
    }
}
