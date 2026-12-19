//! Platform-independent simulation core of the Kern game engine.
//!
//! The core owns the game state and advances it with a fixed timestep.
//! It has no dependency on a browser, a window system or a renderer:
//! frontends (WebAssembly bridge, a future native runtime, tests) feed
//! [`InputState`] in, call [`Engine::update`] and read transforms out.
//!
//! ```
//! use engine_core::{Engine, EngineConfig, InputState, PlayerController, Transform};
//! use engine_core::glam::{Vec2, Vec3};
//!
//! let mut engine = Engine::new(EngineConfig::default());
//! let player = engine.spawn(Transform::from_position(Vec3::ZERO));
//! engine.world_mut().get_mut(player).unwrap().player = Some(PlayerController { speed: 4.0 });
//!
//! engine.set_input(InputState::new(Vec2::new(1.0, 0.0)));
//! let steps = engine.update(1.0 / 60.0);
//! assert_eq!(steps, 1);
//! assert!(engine.world().get(player).unwrap().transform.position.x > 0.0);
//! ```

pub mod collision;
pub use engine::{EnemySpec, GameRule, Weapon};
mod components;
pub mod controller;
pub mod duel;
mod engine;
mod entity;
mod explore;
mod fracture;
mod hash;
mod input;
pub use fracture::Fracture;
mod interaction;
pub mod navigation;
pub mod offline;
pub mod patrol;
pub mod perception;
pub mod physics;
pub mod race;
pub mod replay;
pub mod rewind;
mod rng;
mod road;
pub mod round;
pub mod scenarios;
pub mod shooter_motion;
pub mod shooter_sight;
pub mod shooter_training;
pub mod shooter_weapon;
pub mod shot;
mod signals;
mod surface;
pub mod suspension;
pub mod team;
pub mod traffic;
pub mod vehicle;
mod world;

pub use collision::{
    Aabb, Collider, ColliderId, Contact, ConvexHull, Heightfield, PlanarSpan, RayHit, Shape,
    ShapeError, StaticColliders, StaticShape,
};
pub use components::{PlayerController, Transform, Velocity};
pub use controller::{CHARACTER_PARAM_NAMES, Character, CharacterConfig, CharacterState};
pub use engine::{Engine, EngineConfig, PlaybackError, QueryGrid, QueryStats, VEHICLE_RIDE_HEIGHT};
pub use entity::{Entity, EntityId};
pub use input::InputState;
pub use physics::{Body, BodyKind, CollisionEvent, EventKind, PhysicsConfig};
pub use replay::{Divergence, PlaybackStatus, Replay, ReplayError};
pub use rng::Rng;
pub use vehicle::{VEHICLE_PARAM_NAMES, Vehicle, VehicleParams, VehicleState};
pub use world::World;

/// Re-export so that frontends use the exact same math types as the core.
pub use glam;
