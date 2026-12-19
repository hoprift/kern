//! Small collision layer: static obstacles vs. dynamic entities.
//!
//! - Static shapes: spheres, boxes rotated around +Y (Forma `box` with
//!   `yaw`), fully rotated boxes (`tilt`, `q`), cylinders, convex hulls and
//!   one terrain heightfield (Forma `heightfield`, same surface maths).
//! - Dynamic shapes (entity component): sphere or axis-aligned box.
//! - Queries: overlap (point, sphere, AABB) and raycast.
//! - Response: push out along the contact normal, reflect the normal
//!   velocity with restitution. Optional planar mode for ground vehicles.
//!
//! Broad phase: precomputed world AABBs; from [`GRID_THRESHOLD`] obstacles on
//! a uniform XZ grid (measured need: 1000 dynamics × 1000 statics cost
//! 3.4 ms/tick brute force, see docs/benchmarks.md). Candidates are visited
//! in insertion order, like the brute-force path, so both give the same
//! results. The module is self-contained so a physics library can replace it.

mod convex;
mod heightfield;
pub mod queries;
mod sweep;

use std::collections::HashMap;
use std::fmt;
use std::sync::Arc;

use glam::{Mat3, Quat, Vec3};

pub use convex::{ConvexHull, MAX_HULL_POINTS};
pub use heightfield::Heightfield;

/// Why a collider was rejected (reported, never silently dropped).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShapeError {
    /// NaN or infinite values.
    NonFinite,
    /// Negative/zero size where a positive one is required.
    InvalidSize,
    /// Convex hull input above [`MAX_HULL_POINTS`].
    TooManyPoints,
    /// Flat or collapsed geometry (e.g. coplanar convex points).
    Degenerate,
    /// Array lengths do not match the declared dimensions.
    SizeMismatch,
}

impl ShapeError {
    /// Stable error code for tools and UI.
    pub fn code(self) -> &'static str {
        match self {
            Self::NonFinite => "COLLIDER_NON_FINITE",
            Self::InvalidSize => "COLLIDER_INVALID_SIZE",
            Self::TooManyPoints => "COLLIDER_TOO_MANY_POINTS",
            Self::Degenerate => "COLLIDER_DEGENERATE",
            Self::SizeMismatch => "COLLIDER_SIZE_MISMATCH",
        }
    }
}

impl fmt::Display for ShapeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.code())
    }
}

impl std::error::Error for ShapeError {}

/// From this many static colliders on, `resolve` uses the grid.
pub const GRID_THRESHOLD: usize = 64;
/// Obstacles covering more cells than this are kept in a list that every
/// query checks (huge floors/walls would otherwise fill the grid).
const MAX_CELLS_PER_ITEM: i64 = 256;

/// Axis-aligned bounding box.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Aabb {
    pub min: Vec3,
    pub max: Vec3,
}

impl Aabb {
    pub fn from_center_half(center: Vec3, half: Vec3) -> Self {
        Self {
            min: center - half,
            max: center + half,
        }
    }

    pub fn intersects(&self, other: &Aabb) -> bool {
        self.min.cmple(other.max).all() && other.min.cmple(self.max).all()
    }

    /// Whether `other` lies completely inside `self`.
    pub fn contains_aabb(&self, other: &Aabb) -> bool {
        self.min.cmple(other.min).all() && other.max.cmple(self.max).all()
    }

    pub fn contains(&self, p: Vec3) -> bool {
        self.min.cmple(p).all() && p.cmple(self.max).all()
    }

    pub fn center(&self) -> Vec3 {
        (self.min + self.max) * 0.5
    }

    pub fn half(&self) -> Vec3 {
        (self.max - self.min) * 0.5
    }
}

/// Shape of a dynamic entity, centred on its position.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Shape {
    Sphere {
        radius: f32,
    },
    Aabb {
        half: Vec3,
    },
    /// Orientation follows the entity transform each step.
    Obb {
        half: Vec3,
        rotation: Quat,
    },
}

/// Collider component of a dynamic entity.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Collider {
    pub shape: Shape,
    /// 0 = no bounce, 1 = perfectly elastic.
    pub restitution: f32,
    /// Resolve only on the XZ plane (ground vehicles do not climb obstacles).
    pub planar: bool,
    /// Planar colliders only: the vertical band that counts as an obstacle.
    /// `None` = everything blocks (phase-1 behaviour).
    pub span: Option<PlanarSpan>,
}

/// Vertical band of a planar collider, relative to its base
/// (`position.y - base`): obstacles whose top is at most `step` above the
/// base can be driven over (floor slabs, kerbs) and obstacles starting at or
/// above `height` pass overhead (bridges). Uses the obstacle's bounds.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlanarSpan {
    pub base: f32,
    pub step: f32,
    pub height: f32,
}

impl PlanarSpan {
    pub fn is_valid(&self) -> bool {
        [self.base, self.step, self.height]
            .iter()
            .all(|v| v.is_finite())
            && self.step >= 0.0
            && self.height > self.step
    }

    fn blocks(&self, position: Vec3, obstacle: &Aabb) -> bool {
        let base = position.y - self.base;
        obstacle.max.y > base + self.step && obstacle.min.y < base + self.height
    }
}

impl Collider {
    pub(crate) fn spin_factors(&self) -> (f32, f32) {
        match self.shape {
            Shape::Sphere { radius } => (radius, 2.5),
            Shape::Aabb { half } | Shape::Obb { half, .. } => {
                let r = half.min_element();
                (r, 4.5 * r * r / half.length_squared())
            }
        }
    }
    pub fn sphere(radius: f32) -> Self {
        Self {
            shape: Shape::Sphere { radius },
            restitution: 0.2,
            planar: false,
            span: None,
        }
    }

    pub fn aabb(half: Vec3) -> Self {
        Self {
            shape: Shape::Aabb { half },
            restitution: 0.2,
            planar: false,
            span: None,
        }
    }

    /// Feeds shape, restitution and mode into the engine state hash.
    pub(crate) fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        match self.shape {
            Shape::Sphere { radius } => {
                h.write_u64(2);
                h.write_f32s(&[radius]);
            }
            Shape::Aabb { half } => {
                h.write_u64(3);
                h.write_f32s(&half.to_array());
            }
            Shape::Obb { half, rotation } => {
                h.write_u64(4);
                h.write_f32s(&half.to_array());
                h.write_f32s(&rotation.to_array());
            }
        }
        h.write_f32s(&[self.restitution]);
        h.write_u64(u64::from(self.planar));
        // Only hashed when set, so phase-1 states keep their hashes.
        if let Some(s) = self.span {
            h.write_u64(0x5BA1);
            h.write_f32s(&[s.base, s.step, s.height]);
        }
    }

    pub fn bounds(&self, position: Vec3) -> Aabb {
        match self.shape {
            Shape::Sphere { radius } => Aabb::from_center_half(position, Vec3::splat(radius)),
            Shape::Aabb { half } => Aabb::from_center_half(position, half),
            Shape::Obb { half, rotation } => {
                Aabb::from_center_half(position, rotated_half(rotation, half))
            }
        }
    }
}

/// Static obstacle shape in world space.
#[derive(Debug, Clone, PartialEq)]
pub enum StaticShape {
    Sphere {
        center: Vec3,
        radius: f32,
    },
    /// Box with half extents, rotated by `yaw` around +Y.
    Box {
        center: Vec3,
        half: Vec3,
        yaw: f32,
    },
    /// Box with an arbitrary rotation (Forma `tilt` or `q`).
    OrientedBox {
        center: Vec3,
        half: Vec3,
        rotation: Quat,
    },
    /// Cylinder along its local Y axis (Forma `cylinder`).
    Cylinder {
        center: Vec3,
        radius: f32,
        half_height: f32,
        rotation: Quat,
    },
    /// Segment along local Y, plus a ball at every point of the segment.
    Capsule {
        center: Vec3,
        radius: f32,
        segment: f32,
        rotation: Quat,
    },
    /// Convex hull (Forma `convex`, points in world space).
    Convex(Arc<ConvexHull>),
}

/// AABB half extents of a rotated local box.
fn rotated_half(rotation: Quat, half: Vec3) -> Vec3 {
    let m = Mat3::from_quat(rotation);
    Vec3::new(
        m.x_axis.x.abs() * half.x + m.y_axis.x.abs() * half.y + m.z_axis.x.abs() * half.z,
        m.x_axis.y.abs() * half.x + m.y_axis.y.abs() * half.y + m.z_axis.y.abs() * half.z,
        m.x_axis.z.abs() * half.x + m.y_axis.z.abs() * half.y + m.z_axis.z.abs() * half.z,
    )
}

impl StaticShape {
    /// Forma `tilt` convention: Euler (tilt, yaw, 0) in order "YXZ",
    /// i.e. rotate around local X by `tilt`, then around +Y by `yaw`.
    pub fn forma_rotation(yaw: f32, tilt: f32) -> Quat {
        Quat::from_rotation_y(yaw) * Quat::from_rotation_x(tilt)
    }

    pub fn bounds(&self) -> Aabb {
        match self {
            Self::Sphere { center, radius } => {
                Aabb::from_center_half(*center, Vec3::splat(*radius))
            }
            Self::Box { center, half, yaw } => {
                let (s, c) = yaw.sin_cos();
                let hx = half.x * c.abs() + half.z * s.abs();
                let hz = half.x * s.abs() + half.z * c.abs();
                Aabb::from_center_half(*center, Vec3::new(hx, half.y, hz))
            }
            Self::OrientedBox {
                center,
                half,
                rotation,
            } => Aabb::from_center_half(*center, rotated_half(*rotation, *half)),
            Self::Cylinder {
                center,
                radius,
                half_height,
                rotation,
            } => Aabb::from_center_half(
                *center,
                rotated_half(*rotation, Vec3::new(*radius, *half_height, *radius)),
            ),
            Self::Capsule {
                center,
                radius,
                segment,
                rotation,
            } => Aabb::from_center_half(
                *center,
                (*rotation * Vec3::Y).abs() * *segment + Vec3::splat(*radius),
            ),
            Self::Convex(hull) => hull.bounds(),
        }
    }

    /// Checks values; convex hulls were validated on construction.
    pub fn validate(&self) -> Result<(), ShapeError> {
        let finite = match self {
            Self::Sphere { center, radius } => center.is_finite() && radius.is_finite(),
            Self::Box { center, half, yaw } => {
                center.is_finite() && half.is_finite() && yaw.is_finite()
            }
            Self::OrientedBox {
                center,
                half,
                rotation,
            } => center.is_finite() && half.is_finite() && rotation.is_finite(),
            Self::Cylinder {
                center,
                radius,
                half_height,
                rotation,
            } => {
                center.is_finite()
                    && radius.is_finite()
                    && half_height.is_finite()
                    && rotation.is_finite()
            }
            Self::Capsule {
                center,
                radius,
                segment,
                rotation,
            } => {
                center.is_finite()
                    && radius.is_finite()
                    && segment.is_finite()
                    && rotation.is_finite()
            }
            Self::Convex(_) => true,
        };
        if !finite {
            return Err(ShapeError::NonFinite);
        }
        let sized = match self {
            Self::Sphere { radius, .. } => *radius > 0.0,
            Self::Box { half, .. } => half.cmpge(Vec3::ZERO).all(),
            Self::OrientedBox { half, rotation, .. } => {
                half.cmpge(Vec3::ZERO).all() && (rotation.length() - 1.0).abs() < 1e-3
            }
            Self::Cylinder {
                radius,
                half_height,
                rotation,
                ..
            } => *radius > 0.0 && *half_height > 0.0 && (rotation.length() - 1.0).abs() < 1e-3,
            Self::Capsule {
                radius,
                segment,
                rotation,
                ..
            } => *radius > 0.0 && *segment >= 0.0 && (rotation.length() - 1.0).abs() < 1e-3,
            Self::Convex(_) => true,
        };
        if sized {
            Ok(())
        } else {
            Err(ShapeError::InvalidSize)
        }
    }

    fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        // Tags 0 and 1 and their layout are unchanged since phase 1, so
        // hashes (and replays) of sphere/yaw-box worlds stay valid.
        match self {
            Self::Sphere { center, radius } => {
                h.write_u64(0);
                h.write_f32s(&[center.x, center.y, center.z, *radius]);
            }
            Self::Box { center, half, yaw } => {
                h.write_u64(1);
                h.write_f32s(&[center.x, center.y, center.z, half.x, half.y, half.z, *yaw]);
            }
            Self::OrientedBox {
                center,
                half,
                rotation,
            } => {
                h.write_u64(2);
                h.write_f32s(&center.to_array());
                h.write_f32s(&half.to_array());
                h.write_f32s(&rotation.to_array());
            }
            Self::Cylinder {
                center,
                radius,
                half_height,
                rotation,
            } => {
                h.write_u64(3);
                h.write_f32s(&center.to_array());
                h.write_f32s(&[*radius, *half_height]);
                h.write_f32s(&rotation.to_array());
            }
            Self::Capsule {
                center,
                radius,
                segment,
                rotation,
            } => {
                h.write_u64(5);
                h.write_f32s(&center.to_array());
                h.write_f32s(&[*radius, *segment]);
                h.write_f32s(&rotation.to_array());
            }
            Self::Convex(hull) => {
                h.write_u64(4);
                for p in hull.points() {
                    h.write_f32s(&p.to_array());
                }
            }
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct ColliderId(u32);

impl ColliderId {
    /// Id reported for terrain hits (never used by an obstacle).
    pub const TERRAIN: ColliderId = ColliderId(u32::MAX);

    pub const fn to_bits(self) -> u32 {
        self.0
    }

    pub const fn from_bits(bits: u32) -> Self {
        Self(bits)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct StaticCollider {
    pub id: ColliderId,
    pub shape: StaticShape,
    pub bounds: Aabb,
    pub material: Option<[f32; 2]>,
}

/// Penetration of a dynamic shape into an obstacle.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Contact {
    /// Unit normal pointing from the obstacle towards the dynamic shape.
    pub normal: Vec3,
    pub depth: f32,
}

/// Raycast hit.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RayHit {
    pub id: ColliderId,
    pub distance: f32,
    pub point: Vec3,
}

/// All static obstacles of a world.
#[derive(Debug, Default, Clone)]
pub struct StaticColliders {
    pub(crate) slopes: bool,
    items: Vec<StaticCollider>,
    next_id: u32,
    grid: Option<Grid>,
    /// Set by mutations; [`StaticColliders::update_index`] rebuilds the grid.
    dirty: bool,
    /// Terrain (shared: cloning the colliders does not copy the heights).
    terrain: Option<Arc<Heightfield>>,
}

/// Uniform grid over XZ storing item indices per cell.
#[derive(Debug, Clone)]
struct Grid {
    cell: f32,
    cells: HashMap<(i32, i32), Vec<u32>>,
    /// Items too large for the grid; always candidates.
    large: Vec<u32>,
}

impl Grid {
    fn build(items: &[StaticCollider]) -> Grid {
        // Cell size ≈ twice the typical obstacle footprint.
        let mean = items
            .iter()
            .map(|c| c.bounds.half().x.max(c.bounds.half().z))
            .sum::<f32>()
            / items.len().max(1) as f32;
        let cell = (mean * 2.0).clamp(2.0, 64.0);
        let mut grid = Grid {
            cell,
            cells: HashMap::new(),
            large: Vec::new(),
        };
        for (i, c) in items.iter().enumerate() {
            let (x0, z0, x1, z1) = grid.range(&c.bounds);
            let count = (i64::from(x1) - i64::from(x0) + 1) * (i64::from(z1) - i64::from(z0) + 1);
            if count > MAX_CELLS_PER_ITEM {
                grid.large.push(i as u32);
                continue;
            }
            for x in x0..=x1 {
                for z in z0..=z1 {
                    grid.cells.entry((x, z)).or_default().push(i as u32);
                }
            }
        }
        grid
    }

    fn range(&self, b: &Aabb) -> (i32, i32, i32, i32) {
        let f = |v: f32| {
            (v / self.cell)
                .floor()
                .clamp(i32::MIN as f32, i32::MAX as f32) as i32
        };
        (f(b.min.x), f(b.min.z), f(b.max.x), f(b.max.z))
    }

    // Short, read-only queries may visit an item twice. Never allocate or
    // scan an unbounded rectangle for a long ray.
    fn visit(&self, area: &Aabb, mut visit: impl FnMut(usize) -> bool) -> Option<bool> {
        let (x0, z0, x1, z1) = self.range(area);
        if x1.abs_diff(x0) > 15 || z1.abs_diff(z0) > 15 {
            return None;
        }
        for &i in &self.large {
            if visit(i as usize) {
                return Some(true);
            }
        }
        for x in x0..=x1 {
            for z in z0..=z1 {
                if let Some(list) = self.cells.get(&(x, z)) {
                    for &i in list {
                        if visit(i as usize) {
                            return Some(true);
                        }
                    }
                }
            }
        }
        Some(false)
    }

    /// Sorted, de-duplicated item indices whose cells overlap `area`.
    fn candidates(&self, area: &Aabb, out: &mut Vec<u32>) {
        out.clear();
        out.extend_from_slice(&self.large);
        let (x0, z0, x1, z1) = self.range(area);
        for x in x0..=x1 {
            for z in z0..=z1 {
                if let Some(list) = self.cells.get(&(x, z)) {
                    out.extend_from_slice(list);
                }
            }
        }
        out.sort_unstable();
        out.dedup();
    }
}

impl StaticColliders {
    /// Adds an obstacle; returns `None` for invalid shapes (see [`Self::try_add`]).
    pub fn add(&mut self, shape: StaticShape) -> Option<ColliderId> {
        self.try_add(shape).ok()
    }

    /// Adds an obstacle or tells why it was rejected.
    pub fn try_add(&mut self, shape: StaticShape) -> Result<ColliderId, ShapeError> {
        shape.validate()?;
        self.next_id += 1;
        let id = ColliderId(self.next_id);
        let bounds = shape.bounds();
        self.items.push(StaticCollider {
            id,
            shape,
            bounds,
            material: None,
        });
        self.dirty = true;
        Ok(id)
    }

    /// Sets (or with `None` removes) the terrain heightfield.
    pub fn set_terrain(&mut self, terrain: Option<Heightfield>) {
        self.terrain = terrain.map(Arc::new);
    }

    pub fn terrain(&self) -> Option<&Heightfield> {
        self.terrain.as_deref()
    }

    pub(crate) fn translate_box(&mut self, id: ColliderId, delta: Vec3) -> bool {
        let Some(item) = self.items.iter_mut().find(|item| item.id == id) else {
            return false;
        };
        let StaticShape::Box {
            center,
            half,
            yaw: 0.,
        } = item.shape
        else {
            return false;
        };
        let shape = StaticShape::Box {
            center: center + delta,
            half,
            yaw: 0.,
        };
        if shape.validate().is_err() {
            return false;
        }
        item.bounds = shape.bounds();
        item.shape = shape;
        self.dirty = true;
        true
    }

    // Keep the solid slot stable for ground material and navigation bindings.
    pub(crate) fn set_prop(&mut self, slot: usize, original: &StaticShape, hidden: bool) {
        let Some(item) = self.items.get_mut(slot) else {
            return;
        };
        item.shape = original.clone();
        if hidden && let StaticShape::Box { center, .. } = &mut item.shape {
            center.y = -20000.;
        }
        item.bounds = item.shape.bounds();
        self.dirty = true;
    }

    pub fn remove(&mut self, id: ColliderId) -> bool {
        let before = self.items.len();
        self.items.retain(|c| c.id != id);
        let removed = self.items.len() != before;
        self.dirty |= removed;
        removed
    }

    pub fn clear(&mut self) {
        self.items.clear();
        self.next_id = 0;
        self.grid = None;
        self.dirty = false;
        self.terrain = None;
    }

    /// Rebuilds the broad-phase grid after changes (called once per tick
    /// by the engine; cheap when nothing changed). Until then `resolve`
    /// falls back to brute force, so results never depend on it.
    pub fn update_index(&mut self) {
        if !self.dirty {
            return;
        }
        self.dirty = false;
        self.grid = (self.items.len() >= GRID_THRESHOLD).then(|| Grid::build(&self.items));
    }

    /// Feeds every obstacle (id and exact shape) and the terrain digest into
    /// the engine state hash.
    pub(crate) fn hash_into(&self, h: &mut crate::hash::Fnv1a) {
        if self.slopes {
            h.write_u64(0x534c4f5045);
        }
        for c in &self.items {
            h.write_u64(u64::from(c.id.0));
            c.shape.hash_into(h);
            if let Some(pair) = c.material {
                h.write_u64(0x4d4154);
                h.write_f32s(&pair);
            }
        }
        if let Some(t) = &self.terrain {
            h.write_u64(0x7E77_A1A1);
            h.write_u64(t.digest());
        }
    }

    /// Whether the grid is active (for diagnostics).
    pub fn uses_grid(&self) -> bool {
        self.grid.is_some() && !self.dirty
    }

    pub(crate) fn support(&self, feet: Vec3, range: f32) -> Option<(Vec3, Vec3, f32)> {
        let hit = self.raycast(feet + Vec3::Y * range, -Vec3::Y, range * 2.)?;
        if hit.id == ColliderId::TERRAIN {
            return Some((hit.point, self.terrain()?.normal_at(feet.x, feet.z), 1.));
        }
        let c = self.items.iter().find(|c| c.id == hit.id)?;
        let normal = match c.shape {
            StaticShape::OrientedBox {
                rotation,
                center,
                half,
            } => {
                let n = rotation * Vec3::Y;
                if ((hit.point - center).dot(n) - half.y).abs() > 0.002 {
                    return None;
                }
                n
            }
            StaticShape::Box { .. } => Vec3::Y,
            _ => return None,
        };
        (normal.y >= 0.707).then_some((hit.point, normal, c.material.map_or(1., |m| m[0].min(2.))))
    }

    // Conservative advancement along the separating normal. A centre ray
    // alone misses grazing spheres at the ends of thin barriers.
    pub(crate) fn sweep_ball(&self, start: Vec3, travel: Vec3, radius: f32) -> Option<Vec3> {
        let mut best = 1.0_f32;
        let length = travel.length();
        for c in &self.items {
            let (origin, dir, half, r) = match c.shape {
                StaticShape::Sphere {
                    center,
                    radius: other,
                } => (start - center, travel, Vec3::ZERO, radius + other),
                StaticShape::Box { center, half, yaw } => {
                    let q = Quat::from_rotation_y(-yaw);
                    (q * (start - center), q * travel, half, radius)
                }
                StaticShape::OrientedBox {
                    center,
                    half,
                    rotation,
                } => {
                    let q = rotation.conjugate();
                    (q * (start - center), q * travel, half, radius)
                }
                _ => continue,
            };
            let mut t = 0.;
            for _ in 0..16 {
                let p = origin + dir * t;
                let delta = p - p.clamp(-half, half);
                let gap = delta.length() - r;
                let speed = -delta.normalize_or_zero().dot(dir);
                if speed <= 0. {
                    break;
                }
                if gap <= r * 1e-5 {
                    best = best.min(t + (r * 0.0001) / length);
                    break;
                }
                t += gap / speed;
                if t >= best {
                    break;
                }
            }
        }
        (best < 1.).then_some(start + travel * best)
    }

    pub fn set_material(&mut self, id: ColliderId, friction: f32, restitution: f32) -> bool {
        if !friction.is_finite() || friction < 0. || !(0.0..=1.0).contains(&restitution) {
            return false;
        }
        let Some(c) = self.items.iter_mut().find(|c| c.id == id) else {
            return false;
        };
        c.material = Some([friction, restitution]);
        true
    }

    pub fn len(&self) -> usize {
        self.items.len()
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }

    pub fn iter(&self) -> impl ExactSizeIterator<Item = &StaticCollider> {
        self.items.iter()
    }

    /// Obstacles overlapping an AABB (exact for spheres/boxes, via contact test).
    pub fn query_aabb(&self, area: Aabb) -> impl Iterator<Item = ColliderId> + '_ {
        let probe = Shape::Aabb { half: area.half() };
        let center = area.center();
        self.items
            .iter()
            .filter(move |c| {
                c.bounds.intersects(&area) && contact(probe, center, &c.shape).is_some()
            })
            .map(|c| c.id)
    }

    /// Obstacles overlapping a sphere.
    pub fn overlaps_sphere(&self, center: Vec3, radius: f32) -> bool {
        let area = Aabb::from_center_half(center, Vec3::splat(radius));
        self.grid
            .as_ref()
            .filter(|_| !self.dirty)
            .and_then(|g| {
                g.visit(&area, |i| {
                    let c = &self.items[i];
                    c.bounds.intersects(&area)
                        && contact(Shape::Sphere { radius }, center, &c.shape).is_some()
                })
            })
            .unwrap_or_else(|| self.query_sphere(center, radius).next().is_some())
    }

    /// A spawn must be clear even when the separating normal is vertical
    /// and the planar motion solver cannot push the vehicle sideways.
    pub(crate) fn blocks_spawn(&self, collider: &Collider, p: Vec3) -> bool {
        let bounds = collider.bounds(p);
        self.items.iter().any(|c| {
            bounds.intersects(&c.bounds)
                && collider.span.is_none_or(|span| span.blocks(p, &c.bounds))
                && contact(collider.shape, p, &c.shape).is_some()
        })
    }

    pub fn query_sphere(&self, center: Vec3, radius: f32) -> impl Iterator<Item = ColliderId> + '_ {
        let area = Aabb::from_center_half(center, Vec3::splat(radius));
        self.items
            .iter()
            .filter(move |c| {
                c.bounds.intersects(&area)
                    && contact(Shape::Sphere { radius }, center, &c.shape).is_some()
            })
            .map(|c| c.id)
    }

    /// Obstacles containing a point.
    pub fn query_point(&self, p: Vec3) -> impl Iterator<Item = ColliderId> + '_ {
        self.items
            .iter()
            .filter(move |c| c.bounds.contains(p) && point_inside(p, &c.shape))
            .map(|c| c.id)
    }

    /// Closest hit along a ray within `max_distance`. `direction` need not be normalised.
    pub fn raycast(&self, origin: Vec3, direction: Vec3, max_distance: f32) -> Option<RayHit> {
        if !origin.is_finite() || max_distance.is_nan() || max_distance < 0. {
            return None;
        }
        let dir = direction.try_normalize()?;
        let end = origin + dir * max_distance;
        let area = Aabb {
            min: origin.min(end) - Vec3::splat(0.001),
            max: origin.max(end) + Vec3::splat(0.001),
        };
        let mut best: Option<RayHit> = None;
        let mut best_index = 0;
        let mut check = |i: usize| {
            let c = &self.items[i];
            let limit = best.map_or(max_distance, |b| b.distance);
            if let Some(t) = ray_shape(origin, dir, &c.shape)
                && (t < limit || (t == limit && i >= best_index))
            {
                best_index = i;
                best = Some(RayHit {
                    id: c.id,
                    distance: t,
                    point: origin + dir * t,
                });
            }
            false
        };
        if self
            .grid
            .as_ref()
            .filter(|_| !self.dirty && end.is_finite())
            .and_then(|g| g.visit(&area, &mut check))
            .is_none()
        {
            for i in 0..self.items.len() {
                check(i);
            }
        }
        if let Some(terrain) = &self.terrain {
            let limit = best.map_or(max_distance, |b| b.distance);
            if let Some(t) = terrain.raycast(origin, dir, limit) {
                best = Some(RayHit {
                    id: ColliderId::TERRAIN,
                    distance: t,
                    point: origin + dir * t,
                });
            }
        }
        best
    }

    /// Pushes a dynamic shape out of all obstacles and reflects its
    /// velocity. Returns the number of contacts resolved.
    pub fn resolve(&self, collider: &Collider, position: &mut Vec3, velocity: &mut Vec3) -> u32 {
        self.resolve_with(collider, position, velocity, &mut Vec::new())
    }

    /// Contacts of a collider with the statics and the terrain, without
    /// resolving them. Contacts within `margin` of touching are included
    /// (depth ≥ −margin), so resting bodies keep their support contact for
    /// the solver. Order: obstacle index, then terrain.
    pub fn gather(
        &self,
        collider: &Collider,
        position: Vec3,
        margin: f32,
        scratch: &mut Vec<u32>,
        out: &mut Vec<Contact>,
    ) {
        out.clear();
        self.gather_with(collider, position, margin, scratch, |c, _, _| out.push(c));
    }

    pub(crate) fn gather_with(
        &self,
        collider: &Collider,
        position: Vec3,
        margin: f32,
        scratch: &mut Vec<u32>,
        mut emit: impl FnMut(Contact, Option<[f32; 2]>, Option<&StaticShape>),
    ) {
        let inflated = match collider.shape {
            Shape::Sphere { radius } => Shape::Sphere {
                radius: radius + margin,
            },
            Shape::Aabb { half } => Shape::Aabb {
                half: half + Vec3::splat(margin),
            },
            Shape::Obb { half, rotation } => Shape::Obb {
                half: half + Vec3::splat(margin),
                rotation,
            },
        };
        let probe = Collider {
            shape: inflated,
            ..*collider
        };
        let area = probe.bounds(position);
        let mut visit = |c: &StaticCollider| {
            if !area.intersects(&c.bounds) {
                return;
            }
            if let (true, Some(span)) = (collider.planar, collider.span)
                && !span.blocks(position, &c.bounds)
            {
                return;
            }
            let Some(mut hit) = contact(inflated, position, &c.shape) else {
                return;
            };
            if collider.planar {
                if self.slopes && hit.normal.y >= 0.707 {
                    return;
                }
                hit.normal.y = 0.0;
                let Some(n) = hit.normal.try_normalize() else {
                    return;
                };
                hit.normal = n;
            }
            emit(
                Contact {
                    normal: hit.normal,
                    depth: hit.depth - margin,
                },
                c.material,
                Some(&c.shape),
            );
        };
        match self.grid.as_ref().filter(|_| !self.dirty) {
            Some(grid) => {
                grid.candidates(&area, scratch);
                for &i in scratch.iter() {
                    visit(&self.items[i as usize]);
                }
            }
            None => self.items.iter().for_each(&mut visit),
        }
        if let (Some(terrain), false) = (&self.terrain, collider.planar) {
            let radius = match inflated {
                Shape::Sphere { radius } => radius,
                Shape::Aabb { half } => half.max_element(),
                Shape::Obb { half, rotation } => rotated_half(rotation, half).y,
            };
            if let Some(hit) = terrain.contact_sphere(position, radius) {
                emit(
                    Contact {
                        normal: hit.normal,
                        depth: hit.depth - margin,
                    },
                    None,
                    None,
                );
            }
        }
    }

    /// [`Self::resolve_with`] for rigid bodies: approach speeds below
    /// `restitution_threshold` do not bounce and `friction` slows the
    /// tangential velocity (Coulomb, by the normal velocity removed).
    pub fn resolve_body(
        &self,
        collider: &Collider,
        position: &mut Vec3,
        velocity: &mut Vec3,
        scratch: &mut Vec<u32>,
        response: Response,
    ) -> u32 {
        self.resolve_inner(collider, position, velocity, scratch, response, None)
    }

    /// [`Self::resolve`] with a reusable candidate buffer (no allocation in
    /// steady state).
    pub fn resolve_with(
        &self,
        collider: &Collider,
        position: &mut Vec3,
        velocity: &mut Vec3,
        scratch: &mut Vec<u32>,
    ) -> u32 {
        self.resolve_inner(
            collider,
            position,
            velocity,
            scratch,
            Response::default(),
            None,
        )
    }

    pub(crate) fn resolve_inner(
        &self,
        collider: &Collider,
        position: &mut Vec3,
        velocity: &mut Vec3,
        scratch: &mut Vec<u32>,
        response: Response,
        mut angular: Option<&mut Vec3>,
    ) -> u32 {
        let grid = self.grid.as_ref().filter(|_| !self.dirty);
        let mut contacts = 0;
        // Two passes settle most corner cases (two walls at once).
        for _ in 0..2 {
            let mut moved = false;
            let mut visit = |c: &StaticCollider, position: &mut Vec3, velocity: &mut Vec3| {
                if !collider.bounds(*position).intersects(&c.bounds) {
                    return;
                }
                if let (true, Some(span)) = (collider.planar, collider.span)
                    && !span.blocks(*position, &c.bounds)
                {
                    return;
                }
                let Some(mut hit) = contact(collider.shape, *position, &c.shape) else {
                    return;
                };
                if collider.planar {
                    if self.slopes && hit.normal.y >= 0.707 {
                        return;
                    }
                    hit.normal.y = 0.0;
                    let Some(n) = hit.normal.try_normalize() else {
                        return; // pure vertical contact: ignored for ground vehicles
                    };
                    hit.normal = n;
                }
                *position += hit.normal * hit.depth;
                let [friction, restitution] = mix_material(
                    response.friction,
                    collider.restitution,
                    c.material,
                    response.combine,
                );
                Response {
                    friction,
                    ..response
                }
                .apply(
                    hit.normal,
                    velocity,
                    &Collider {
                        restitution,
                        ..*collider
                    },
                    angular.as_deref_mut(),
                );
                contacts += 1;
                moved = true;
            };
            match grid {
                Some(grid) => {
                    // Query area grown by the collider size; pushes rarely
                    // leave it. If one does, the rest of the pass continues
                    // brute force from the current index, so the result is
                    // identical to the brute-force path in every case.
                    let b = collider.bounds(*position);
                    let area = Aabb::from_center_half(b.center(), b.half() * 3.0);
                    grid.candidates(&area, scratch);
                    let mut resume = None;
                    for &i in scratch.iter() {
                        visit(&self.items[i as usize], position, velocity);
                        if !area.contains_aabb(&collider.bounds(*position)) {
                            resume = Some(i as usize + 1);
                            break;
                        }
                    }
                    if let Some(start) = resume {
                        for c in &self.items[start..] {
                            visit(c, position, velocity);
                        }
                    }
                }
                None => {
                    for c in &self.items {
                        visit(c, position, velocity);
                    }
                }
            }
            // Terrain: full 3D response only. Planar colliders (ground
            // vehicles) follow the terrain height instead (Engine::step).
            if let (Some(terrain), false) = (&self.terrain, collider.planar) {
                let radius = match collider.shape {
                    Shape::Sphere { radius } => radius,
                    Shape::Aabb { half } => half.max_element(),
                    Shape::Obb { half, rotation } => rotated_half(rotation, half).y,
                };
                if let Some(hit) = terrain.contact_sphere(*position, radius) {
                    *position += hit.normal * hit.depth;
                    response.apply(hit.normal, velocity, collider, angular.as_deref_mut());
                    contacts += 1;
                    moved = true;
                }
            }
            if !moved {
                break;
            }
        }
        contacts
    }
}

/// Pair rule for a material coefficient. Standard preserves existing replay arithmetic.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum Combine {
    #[default]
    Standard,
    Minimum,
    Mean,
    Maximum,
}
impl Combine {
    pub(crate) fn apply(self, a: f32, b: f32, standard: impl FnOnce() -> f32) -> f32 {
        match self {
            Self::Standard => standard(),
            Self::Minimum => a.min(b),
            Self::Mean => a * 0.5 + b * 0.5,
            Self::Maximum => a.max(b),
        }
    }
}

/// Velocity response against static colliders. The default (no threshold,
/// no friction) is the phase-1 behaviour.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Response {
    pub restitution_threshold: f32,
    pub friction: f32,
    pub combine: [Combine; 2],
}

pub(crate) fn mix_material(
    mu: f32,
    bounce: f32,
    surface: Option<[f32; 2]>,
    rules: [Combine; 2],
) -> [f32; 2] {
    match surface {
        Some([other, elasticity]) => [
            rules[0].apply(mu, other, || mu.sqrt() * other.sqrt()),
            rules[1].apply(bounce, elasticity, || bounce.max(elasticity)),
        ],
        None => [mu, bounce],
    }
}

impl Response {
    fn apply(
        &self,
        normal: Vec3,
        velocity: &mut Vec3,
        collider: &Collider,
        angular: Option<&mut Vec3>,
    ) {
        let restitution = collider.restitution;
        let vn = velocity.dot(normal);
        if vn >= 0.0 {
            return;
        }
        let e = if -vn < self.restitution_threshold {
            0.0
        } else {
            restitution
        };
        *velocity -= normal * vn * (1.0 + e);
        if self.friction > 0.0 {
            let mut vt = *velocity - normal * velocity.dot(normal);
            let (radius, k) = collider.spin_factors();
            if let Some(w) = angular.as_deref() {
                vt = (vt + normal.cross(*w) * radius) / (1. + k);
            }
            let len = vt.length();
            if len > 0.0 {
                // Coulomb: tangential change bounded by mu * normal change.
                let cut = (self.friction * -vn * (1.0 + e)).min(len);
                let dv = vt * (cut / len);
                *velocity -= dv;
                if let Some(w) = angular
                    && radius > 0.
                {
                    *w += normal.cross(dv) * (k / radius);
                }
            }
        }
    }
}

/// Contact of a dynamic shape at `position` with an obstacle, if penetrating.
///
/// A dynamic AABB uses a separating-axis test against rotated boxes.
/// Cylinders and hulls still use a sphere with the largest half extent.
pub fn contact(shape: Shape, position: Vec3, obstacle: &StaticShape) -> Option<Contact> {
    match (shape, obstacle) {
        (Shape::Obb { half, rotation }, other) => {
            let inv = rotation.conjugate();
            let local = match *other {
                StaticShape::Sphere { center, radius } => {
                    let mut hit = sphere_vs_local_box(inv * (center - position), radius, half)?;
                    hit.normal = -hit.normal;
                    hit
                }
                // Upright cylinders against yaw boxes: test the rounded XZ
                // footprint and the cap separately, not a circumscribed ball.
                StaticShape::Cylinder {
                    center,
                    radius,
                    half_height,
                    rotation: q,
                } if (q * Vec3::Y).y.abs() > 0.999999
                    && (rotation * Vec3::Y).y.abs() > 0.999999 =>
                {
                    let p = inv * (center - position);
                    let overlap = half.y + half_height - p.y.abs();
                    if overlap <= 0. {
                        return None;
                    }
                    let mut side = sphere_vs_local_box(
                        Vec3::new(p.x, 0., p.z),
                        radius,
                        Vec3::new(half.x, f32::MAX, half.z),
                    )?;
                    side.normal = -side.normal;
                    if overlap < side.depth {
                        Contact {
                            normal: if p.y > 0. { -Vec3::Y } else { Vec3::Y },
                            depth: overlap,
                        }
                    } else {
                        side
                    }
                }
                StaticShape::Box {
                    center,
                    half: b,
                    yaw,
                } => box_contact(
                    inv * (position - center),
                    half,
                    b,
                    inv * Quat::from_rotation_y(yaw),
                )?,
                StaticShape::OrientedBox {
                    center,
                    half: b,
                    rotation: q,
                } => box_contact(inv * (position - center), half, b, inv * q)?,
                _ => {
                    return contact(
                        Shape::Sphere {
                            radius: half.max_element(),
                        },
                        position,
                        other,
                    );
                }
            };
            Some(Contact {
                normal: rotation * local.normal,
                depth: local.depth,
            })
        }
        (
            Shape::Sphere { radius },
            StaticShape::Capsule {
                center,
                radius: r,
                segment,
                rotation,
            },
        ) => {
            let axis = *rotation * Vec3::Y;
            let closest = *center + axis * (position - *center).dot(axis).clamp(-segment, *segment);
            let d = position - closest;
            let depth = radius + r - d.length();
            (depth > 0.0).then(|| Contact {
                normal: d.try_normalize().unwrap_or(*rotation * Vec3::X),
                depth,
            })
        }
        (Shape::Sphere { radius }, StaticShape::Sphere { center, radius: r2 }) => {
            let d = position - *center;
            let dist = d.length();
            let depth = radius + r2 - dist;
            (depth > 0.0).then(|| Contact {
                normal: d.try_normalize().unwrap_or(Vec3::Y),
                depth,
            })
        }
        (Shape::Sphere { radius }, StaticShape::Box { center, half, yaw }) => {
            let rot = Quat::from_rotation_y(*yaw);
            let local = rot.inverse() * (position - *center);
            sphere_vs_local_box(local, radius, *half).map(|c| Contact {
                normal: rot * c.normal,
                depth: c.depth,
            })
        }
        (
            Shape::Sphere { radius },
            StaticShape::OrientedBox {
                center,
                half,
                rotation,
            },
        ) => {
            let local = rotation.inverse() * (position - *center);
            sphere_vs_local_box(local, radius, *half).map(|c| Contact {
                normal: *rotation * c.normal,
                depth: c.depth,
            })
        }
        (
            Shape::Sphere { radius },
            StaticShape::Cylinder {
                center,
                radius: rc,
                half_height,
                rotation,
            },
        ) => {
            let local = rotation.inverse() * (position - *center);
            sphere_vs_local_cylinder(local, radius, *rc, *half_height).map(|c| Contact {
                normal: *rotation * c.normal,
                depth: c.depth,
            })
        }
        (Shape::Sphere { radius }, StaticShape::Convex(hull)) => {
            hull.contact_sphere(position, radius)
        }
        (Shape::Aabb { half }, StaticShape::Sphere { center, radius }) => {
            // Closest point of the dynamic box to the sphere centre.
            let local = *center - position;
            sphere_vs_local_box(local, *radius, half).map(|c| Contact {
                normal: -c.normal,
                depth: c.depth,
            })
        }
        (
            Shape::Aabb { half },
            StaticShape::Box {
                center,
                half: b,
                yaw,
            },
        ) => {
            if *yaw == 0.0 {
                aabb_vs_aabb(Aabb::from_center_half(position, half), obstacle.bounds())
            } else {
                box_contact(position - *center, half, *b, Quat::from_rotation_y(*yaw))
            }
        }
        (
            Shape::Aabb { half },
            StaticShape::OrientedBox {
                center,
                half: b,
                rotation,
            },
        ) => box_contact(position - *center, half, *b, *rotation),
        (
            Shape::Aabb { half },
            StaticShape::Capsule { .. } | StaticShape::Cylinder { .. } | StaticShape::Convex(_),
        ) => contact(
            Shape::Sphere {
                radius: half.max_element(),
            },
            position,
            obstacle,
        ),
    }
}

/// Sphere at `p` (cylinder-local, axis = Y) vs. cylinder centred at the origin.
fn sphere_vs_local_cylinder(p: Vec3, radius: f32, rc: f32, hh: f32) -> Option<Contact> {
    let radial = Vec3::new(p.x, 0.0, p.z);
    let dist_r = radial.length();
    let dir_r = if dist_r > 1e-6 {
        radial / dist_r
    } else {
        Vec3::X
    };
    let inside_r = dist_r <= rc;
    let inside_y = p.y.abs() <= hh;
    if inside_r && inside_y {
        // Centre inside: leave through the side or the nearer cap.
        let side = rc - dist_r;
        let cap = hh - p.y.abs();
        return Some(if side < cap {
            Contact {
                normal: dir_r,
                depth: side + radius,
            }
        } else {
            Contact {
                normal: if p.y >= 0.0 { Vec3::Y } else { Vec3::NEG_Y },
                depth: cap + radius,
            }
        });
    }
    let closest = dir_r * dist_r.min(rc) + Vec3::Y * p.y.clamp(-hh, hh);
    let d = p - closest;
    let dist = d.length();
    (dist < radius && dist > 1e-9).then(|| Contact {
        normal: d / dist,
        depth: radius - dist,
    })
}

/// Sphere at `p` (box-local coordinates) vs. box centred at the origin.
fn sphere_vs_local_box(p: Vec3, radius: f32, half: Vec3) -> Option<Contact> {
    let closest = p.clamp(-half, half);
    let d = p - closest;
    let dist_sq = d.length_squared();
    if dist_sq > 1e-12 {
        let dist = dist_sq.sqrt();
        return (dist < radius).then(|| Contact {
            normal: d / dist,
            depth: radius - dist,
        });
    }
    // Centre inside the box: leave through the nearest face.
    let to_face = half - p.abs();
    let (axis, depth) = [(0, to_face.x), (1, to_face.y), (2, to_face.z)]
        .into_iter()
        .min_by(|a, b| a.1.total_cmp(&b.1))
        .expect("three axes");
    let mut normal = Vec3::ZERO;
    normal[axis] = if p[axis] >= 0.0 { 1.0 } else { -1.0 };
    Some(Contact {
        normal,
        depth: depth + radius,
    })
}

/// Test face normals and the nine possible edge pairs in fixed order.
/// The shortest translation points from the obstacle to the moving box.
fn box_contact(delta: Vec3, a: Vec3, b: Vec3, rotation: Quat) -> Option<Contact> {
    let axes = [Vec3::X, Vec3::Y, Vec3::Z];
    let other = axes.map(|v| rotation * v);
    let mut best = Contact {
        normal: Vec3::ZERO,
        depth: f32::INFINITY,
    };
    let edges = axes.into_iter().flat_map(|u| other.map(|v| u.cross(v)));
    for axis in axes.into_iter().chain(other).chain(edges) {
        if axis.length_squared() < 1e-12 {
            continue;
        }
        let n = axis.normalize();
        let d = delta.dot(n);
        let local = Vec3::new(other[0].dot(n), other[1].dot(n), other[2].dot(n));
        let overlap = a.dot(n.abs()) + b.dot(local.abs()) - d.abs();
        if overlap <= 0.0 {
            return None;
        }
        if overlap < best.depth {
            best = Contact {
                normal: if d < 0.0 { -n } else { n },
                depth: overlap,
            };
        }
    }
    Some(best)
}

pub(crate) fn aabb_vs_aabb(a: Aabb, b: Aabb) -> Option<Contact> {
    if !a.intersects(&b) {
        return None;
    }
    // The intersection width underestimates separation when one interval
    // contains the other, e.g. a thin wall fully inside a moving box.
    let overlap = (a.max - b.min).min(b.max - a.min);
    let delta = a.center() - b.center();
    let (axis, depth) = [(0, overlap.x), (1, overlap.y), (2, overlap.z)]
        .into_iter()
        .min_by(|x, y| x.1.total_cmp(&y.1))
        .expect("three axes");
    if depth <= 0.0 {
        return None;
    }
    let mut normal = Vec3::ZERO;
    normal[axis] = if delta[axis] >= 0.0 { 1.0 } else { -1.0 };
    Some(Contact { normal, depth })
}

pub(crate) fn point_inside(p: Vec3, shape: &StaticShape) -> bool {
    match shape {
        StaticShape::Sphere { center, radius } => p.distance_squared(*center) <= radius * radius,
        StaticShape::Box { center, half, yaw } => {
            let local = Quat::from_rotation_y(-yaw) * (p - *center);
            local.abs().cmple(*half).all()
        }
        StaticShape::OrientedBox {
            center,
            half,
            rotation,
        } => {
            let local = rotation.inverse() * (p - *center);
            local.abs().cmple(*half).all()
        }
        StaticShape::Cylinder {
            center,
            radius,
            half_height,
            rotation,
        } => {
            let l = rotation.inverse() * (p - *center);
            l.y.abs() <= *half_height && l.x * l.x + l.z * l.z <= radius * radius
        }
        StaticShape::Capsule {
            center,
            radius,
            segment,
            rotation,
        } => {
            let mut l = rotation.inverse() * (p - *center);
            l.y -= l.y.clamp(-segment, *segment);
            l.length_squared() <= radius * radius
        }
        StaticShape::Convex(hull) => hull.contains(p),
    }
}

/// Distance along a normalised ray to the shape surface (0 if starting inside).
pub(crate) fn ray_shape(origin: Vec3, dir: Vec3, shape: &StaticShape) -> Option<f32> {
    match shape {
        StaticShape::Sphere { center, radius } => {
            let m = origin - *center;
            let b = m.dot(dir);
            let c = m.length_squared() - radius * radius;
            if c <= 0.0 {
                return Some(0.0);
            }
            let disc = b * b - c;
            if b > 0.0 || disc < 0.0 {
                return None;
            }
            Some(-b - disc.sqrt())
        }
        StaticShape::Box { center, half, yaw } => {
            let inv = Quat::from_rotation_y(-yaw);
            ray_local_box(inv * (origin - *center), inv * dir, *half)
        }
        StaticShape::OrientedBox {
            center,
            half,
            rotation,
        } => {
            let inv = rotation.inverse();
            ray_local_box(inv * (origin - *center), inv * dir, *half)
        }
        StaticShape::Cylinder {
            center,
            radius,
            half_height,
            rotation,
        } => {
            let inv = rotation.inverse();
            ray_local_cylinder(inv * (origin - *center), inv * dir, *radius, *half_height)
        }
        StaticShape::Capsule {
            center,
            radius,
            segment,
            rotation,
        } => {
            let inv = rotation.inverse();
            let side = ray_local_cylinder(inv * (origin - *center), inv * dir, *radius, *segment);
            let cap = |sign: f32| {
                ray_shape(
                    origin,
                    dir,
                    &StaticShape::Sphere {
                        center: *center + (*rotation * Vec3::Y) * (*segment * sign),
                        radius: *radius,
                    },
                )
            };
            [side, cap(-1.0), cap(1.0)]
                .into_iter()
                .flatten()
                .min_by(f32::total_cmp)
        }
        StaticShape::Convex(hull) => hull.raycast(origin, dir),
    }
}

fn ray_local_box(o: Vec3, d: Vec3, half: Vec3) -> Option<f32> {
    let (mut t_min, mut t_max) = (0.0_f32, f32::INFINITY);
    for k in 0..3 {
        if d[k].abs() < 1e-12 {
            if o[k].abs() > half[k] {
                return None;
            }
        } else {
            let t1 = (-half[k] - o[k]) / d[k];
            let t2 = (half[k] - o[k]) / d[k];
            t_min = t_min.max(t1.min(t2));
            t_max = t_max.min(t1.max(t2));
            if t_min > t_max {
                return None;
            }
        }
    }
    Some(t_min)
}

/// Ray vs. Y-axis cylinder at the origin: side (quadratic) and caps.
fn ray_local_cylinder(o: Vec3, d: Vec3, r: f32, hh: f32) -> Option<f32> {
    if o.y.abs() <= hh && o.x * o.x + o.z * o.z <= r * r {
        return Some(0.0);
    }
    let mut best: Option<f32> = None;
    let mut take = |t: f32| {
        if t >= 0.0 && best.is_none_or(|b| t < b) {
            best = Some(t);
        }
    };
    let a = d.x * d.x + d.z * d.z;
    if a > 1e-12 {
        let b = o.x * d.x + o.z * d.z;
        let c = o.x * o.x + o.z * o.z - r * r;
        let disc = b * b - a * c;
        if disc >= 0.0 {
            let t = (-b - disc.sqrt()) / a;
            if (o.y + d.y * t).abs() <= hh {
                take(t);
            }
        }
    }
    if d.y.abs() > 1e-12 {
        for cap in [hh, -hh] {
            let t = (cap - o.y) / d.y;
            let p = o + d * t;
            if p.x * p.x + p.z * p.z <= r * r {
                take(t);
            }
        }
    }
    best
}

#[cfg(test)]
mod grid_tests {
    use super::*;
    use crate::Rng;

    fn random_world(n: usize, seed: u64) -> StaticColliders {
        let mut rng = Rng::new(seed);
        let mut s = StaticColliders::default();
        for i in 0..n {
            let c = Vec3::new(rng.range(-80.0, 80.0), 1.0, rng.range(-80.0, 80.0));
            if i % 3 == 0 {
                s.add(StaticShape::Sphere {
                    center: c,
                    radius: rng.range(0.3, 3.0),
                });
            } else {
                let half = Vec3::new(rng.range(0.3, 4.0), 1.0, rng.range(0.3, 4.0));
                s.add(StaticShape::Box {
                    center: c,
                    half,
                    yaw: rng.range(-3.0, 3.0),
                });
            }
        }
        // One huge floor-like box goes to the "large" list.
        s.add(StaticShape::Box {
            center: Vec3::new(0.0, -5.0, 0.0),
            half: Vec3::new(500.0, 1.0, 500.0),
            yaw: 0.0,
        });
        s
    }

    #[test]
    fn indexed_queries_match_scan() {
        let mut indexed = random_world(800, 3);
        let brute = indexed.clone();
        indexed.update_index();
        let mut rng = Rng::new(54);
        for i in 0..1500 {
            let p = Vec3::new(rng.range(-85., 85.), 1., rng.range(-85., 85.));
            let d = Vec3::new(rng.range(-1., 1.), -0.1, rng.range(-1., 1.));
            let len = if i % 3 == 0 { 1000. } else { 12. };
            assert_eq!(indexed.raycast(p, d, len), brute.raycast(p, d, len));
            assert_eq!(
                indexed.overlaps_sphere(p, 0.5),
                brute.query_sphere(p, 0.5).next().is_some()
            );
        }
    }

    #[test]
    fn grid_matches_brute_force() {
        let mut indexed = random_world(800, 3);
        let brute = indexed.clone();
        indexed.update_index();
        assert!(indexed.uses_grid() && !brute.uses_grid());
        let mut rng = Rng::new(9);
        let mut scratch = Vec::new();
        for _ in 0..4000 {
            let p = Vec3::new(rng.range(-85.0, 85.0), 0.5, rng.range(-85.0, 85.0));
            let v = Vec3::new(rng.range(-20.0, 20.0), 0.0, rng.range(-20.0, 20.0));
            let collider = if rng.next_f32() < 0.5 {
                Collider {
                    planar: true,
                    ..Collider::sphere(rng.range(0.3, 2.0))
                }
            } else {
                Collider::aabb(Vec3::splat(rng.range(0.3, 1.5)))
            };
            let (mut pa, mut va, mut pb, mut vb) = (p, v, p, v);
            let ca = indexed.resolve_with(&collider, &mut pa, &mut va, &mut scratch);
            let cb = brute.resolve(&collider, &mut pb, &mut vb);
            assert_eq!((ca, pa, va), (cb, pb, vb), "at {p}");
        }
    }

    #[test]
    fn index_follows_mutations() {
        let mut s = random_world(100, 4);
        s.update_index();
        assert!(s.uses_grid());
        let id = s
            .add(StaticShape::Sphere {
                center: Vec3::new(200.0, 0.0, 0.0),
                radius: 2.0,
            })
            .unwrap();
        // Dirty: falls back to brute force, still sees the new obstacle.
        assert!(!s.uses_grid());
        let (mut p, mut v) = (Vec3::new(201.0, 0.0, 0.0), Vec3::ZERO);
        assert!(s.resolve(&Collider::sphere(1.0), &mut p, &mut v) > 0);
        s.update_index();
        assert!(s.uses_grid());
        let (mut p, mut v) = (Vec3::new(201.0, 0.0, 0.0), Vec3::ZERO);
        assert!(s.resolve(&Collider::sphere(1.0), &mut p, &mut v) > 0);
        assert!(s.remove(id));
        s.update_index();
        let (mut p, mut v) = (Vec3::new(201.0, 0.0, 0.0), Vec3::ZERO);
        assert_eq!(s.resolve(&Collider::sphere(1.0), &mut p, &mut v), 0);
        s.clear();
        s.update_index();
        assert!(!s.uses_grid());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::FRAC_PI_4;

    const EPS: f32 = 1e-4;

    #[test]
    fn switching_a_prop_preserves_other_collider_slots() {
        let mut s = StaticColliders::default();
        let gate = boxed(Vec3::X * 3., Vec3::ONE, 0.);
        s.add(gate.clone()).unwrap();
        s.add(boxed(Vec3::X * 7., Vec3::ONE, 0.)).unwrap();
        for (hidden, distance) in [(true, 6.), (false, 2.)] {
            s.set_prop(0, &gate, hidden);
            assert_eq!(s.iter().len(), 2);
            assert_eq!(
                s.raycast(Vec3::ZERO, Vec3::X, 10.).unwrap().distance,
                distance
            );
        }
    }

    fn boxed(center: Vec3, half: Vec3, yaw: f32) -> StaticShape {
        StaticShape::Box { center, half, yaw }
    }

    #[test]
    fn aabb_basics() {
        let a = Aabb::from_center_half(Vec3::ZERO, Vec3::ONE);
        assert!(a.intersects(&Aabb::from_center_half(Vec3::new(1.5, 0.0, 0.0), Vec3::ONE)));
        assert!(!a.intersects(&Aabb::from_center_half(Vec3::new(2.5, 0.0, 0.0), Vec3::ONE)));
        assert!(a.contains(Vec3::splat(0.99)));
        assert!(!a.contains(Vec3::new(1.01, 0.0, 0.0)));
    }

    #[test]
    fn rotated_wall_rejects_empty_corners_and_separates_on_face() {
        let wall = boxed(
            Vec3::ZERO,
            Vec3::new(4., 2., 0.1),
            std::f32::consts::FRAC_PI_4,
        );
        let shape = Shape::Aabb {
            half: Vec3::splat(0.25),
        };
        assert!(contact(shape, Vec3::new(2., 0., 2.), &wall).is_none());
        let n = Vec3::new(1., 0., 1.).normalize();
        let p = n * 0.4;
        let hit = contact(shape, p, &wall).unwrap();
        assert!(hit.normal.dot(n) > 0.999);
        assert!(contact(shape, p + hit.normal * (hit.depth + 0.001), &wall).is_none());
    }

    #[test]
    fn tilted_box_contacts_are_finite_and_repeatable() {
        for i in 0..80 {
            let rot = Quat::from_rotation_y(i as f32 * 0.17) * Quat::from_rotation_x(0.31);
            let wall = StaticShape::OrientedBox {
                center: Vec3::ZERO,
                half: Vec3::new(3., 0.15, 1.),
                rotation: rot,
            };
            let shape = Shape::Aabb {
                half: Vec3::new(0.2, 0.3, 0.4),
            };
            let p = rot * Vec3::Y * 0.32;
            let hit = contact(shape, p, &wall).unwrap();
            assert!(hit.normal.is_normalized() && hit.depth > 0.);
            assert_eq!(contact(shape, p, &wall).unwrap().normal, hit.normal);
            assert!(contact(shape, p + hit.normal * (hit.depth + 0.001), &wall).is_none());
        }
    }

    #[test]
    fn rotated_box_bounds_grow() {
        let b = boxed(Vec3::ZERO, Vec3::new(1.0, 1.0, 1.0), FRAC_PI_4).bounds();
        assert!((b.max.x - 2f32.sqrt()).abs() < EPS);
        assert!((b.max.y - 1.0).abs() < EPS);
    }

    #[test]
    fn sphere_vs_sphere() {
        let c = contact(
            Shape::Sphere { radius: 1.0 },
            Vec3::new(1.5, 0.0, 0.0),
            &StaticShape::Sphere {
                center: Vec3::ZERO,
                radius: 1.0,
            },
        )
        .unwrap();
        assert!((c.depth - 0.5).abs() < EPS);
        assert!((c.normal - Vec3::X).length() < EPS);
        assert!(
            contact(
                Shape::Sphere { radius: 1.0 },
                Vec3::new(2.1, 0.0, 0.0),
                &StaticShape::Sphere {
                    center: Vec3::ZERO,
                    radius: 1.0
                }
            )
            .is_none()
        );
    }

    #[test]
    fn sphere_vs_box_face_edge_inside() {
        let b = boxed(Vec3::ZERO, Vec3::ONE, 0.0);
        let face = contact(Shape::Sphere { radius: 0.5 }, Vec3::new(1.3, 0.0, 0.0), &b).unwrap();
        assert!((face.normal - Vec3::X).length() < EPS && (face.depth - 0.2).abs() < EPS);
        let edge = contact(Shape::Sphere { radius: 0.5 }, Vec3::new(1.2, 0.0, 1.2), &b).unwrap();
        assert!((edge.normal - Vec3::new(1.0, 0.0, 1.0).normalize()).length() < EPS);
        let inside = contact(Shape::Sphere { radius: 0.5 }, Vec3::new(0.0, 0.0, -0.9), &b).unwrap();
        assert!((inside.normal + Vec3::Z).length() < EPS && (inside.depth - 0.6).abs() < EPS);
        assert!(contact(Shape::Sphere { radius: 0.5 }, Vec3::new(1.6, 0.0, 0.0), &b).is_none());
    }

    #[test]
    fn sphere_vs_rotated_box() {
        // Box rotated 45°: its corner points along +X at distance √2.
        let b = boxed(Vec3::ZERO, Vec3::ONE, FRAC_PI_4);
        assert!(contact(Shape::Sphere { radius: 0.5 }, Vec3::new(1.8, 0.0, 0.0), &b).is_some());
        assert!(contact(Shape::Sphere { radius: 0.5 }, Vec3::new(2.0, 0.0, 0.0), &b).is_none());
        // Along the rotated face normal (45°) the surface is at distance 1.
        let n = Vec3::new(1.0, 0.0, -1.0).normalize();
        let c = contact(Shape::Sphere { radius: 0.5 }, n * 1.3, &b).unwrap();
        assert!((c.normal - n).length() < 1e-3, "{}", c.normal);
        assert!((c.depth - 0.2).abs() < 1e-3);
    }

    #[test]
    fn aabb_vs_sphere_and_aabb() {
        let s = StaticShape::Sphere {
            center: Vec3::ZERO,
            radius: 1.0,
        };
        let c = contact(
            Shape::Aabb {
                half: Vec3::splat(0.5),
            },
            Vec3::new(1.3, 0.0, 0.0),
            &s,
        )
        .unwrap();
        assert!((c.normal - Vec3::X).length() < EPS && (c.depth - 0.2).abs() < EPS);
        let b = boxed(Vec3::ZERO, Vec3::ONE, 0.0);
        let c = contact(
            Shape::Aabb {
                half: Vec3::splat(0.5),
            },
            Vec3::new(0.0, 0.0, -1.4),
            &b,
        )
        .unwrap();
        assert!((c.normal + Vec3::Z).length() < EPS && (c.depth - 0.1).abs() < EPS);
    }

    #[test]
    fn invalid_shapes_are_rejected() {
        let mut s = StaticColliders::default();
        assert!(
            s.add(StaticShape::Sphere {
                center: Vec3::ZERO,
                radius: -1.0
            })
            .is_none()
        );
        assert!(s.add(boxed(Vec3::NAN, Vec3::ONE, 0.0)).is_none());
        assert!(s.add(boxed(Vec3::ZERO, Vec3::ONE, 0.0)).is_some());
        assert_eq!(s.len(), 1);
    }

    #[test]
    fn queries() {
        let mut s = StaticColliders::default();
        let a = s.add(boxed(Vec3::ZERO, Vec3::ONE, 0.0)).unwrap();
        let b = s
            .add(StaticShape::Sphere {
                center: Vec3::new(5.0, 0.0, 0.0),
                radius: 1.0,
            })
            .unwrap();
        assert_eq!(s.query_point(Vec3::splat(0.5)).collect::<Vec<_>>(), vec![a]);
        assert_eq!(
            s.query_sphere(Vec3::new(3.0, 0.0, 0.0), 1.2)
                .collect::<Vec<_>>(),
            vec![b]
        );
        assert_eq!(
            s.query_aabb(Aabb::from_center_half(
                Vec3::new(2.5, 0.0, 0.0),
                Vec3::splat(1.6)
            ))
            .count(),
            2
        );
        let hit = s
            .raycast(Vec3::new(-10.0, 0.0, 0.0), Vec3::X, 100.0)
            .unwrap();
        assert_eq!(hit.id, a);
        assert!((hit.distance - 9.0).abs() < EPS);
        let hit = s
            .raycast(Vec3::new(10.0, 0.0, 0.0), -Vec3::X * 3.0, 100.0)
            .unwrap();
        assert_eq!(hit.id, b);
        assert!((hit.distance - 4.0).abs() < EPS);
        assert!(
            s.raycast(Vec3::new(-10.0, 5.0, 0.0), Vec3::X, 100.0)
                .is_none()
        );
        assert!(
            s.raycast(Vec3::new(-10.0, 0.0, 0.0), Vec3::X, 5.0)
                .is_none()
        );
        assert!(s.remove(a));
        assert!(!s.remove(a));
    }

    #[test]
    fn resolve_pushes_out_and_bounces() {
        let mut s = StaticColliders::default();
        s.add(boxed(Vec3::ZERO, Vec3::ONE, 0.0));
        let collider = Collider {
            restitution: 0.5,
            ..Collider::sphere(0.5)
        };
        let mut p = Vec3::new(1.3, 0.0, 0.0);
        let mut v = Vec3::new(-4.0, 0.0, 1.0);
        assert_eq!(s.resolve(&collider, &mut p, &mut v), 1);
        assert!((p.x - 1.5).abs() < EPS);
        assert!((v - Vec3::new(2.0, 0.0, 1.0)).length() < EPS, "{v}");
        // Moving away is not reflected.
        let mut v2 = Vec3::new(3.0, 0.0, 0.0);
        let mut p2 = Vec3::new(1.4, 0.0, 0.0);
        s.resolve(&collider, &mut p2, &mut v2);
        assert_eq!(v2, Vec3::new(3.0, 0.0, 0.0));
    }

    #[test]
    fn planar_resolution_keeps_height() {
        let mut s = StaticColliders::default();
        s.add(boxed(
            Vec3::new(0.0, 0.5, 0.0),
            Vec3::new(1.0, 0.5, 1.0),
            0.0,
        ));
        let collider = Collider {
            planar: true,
            ..Collider::sphere(1.0)
        };
        let mut p = Vec3::new(1.5, 0.5, 0.0);
        let mut v = Vec3::new(-5.0, 0.0, 0.0);
        s.resolve(&collider, &mut p, &mut v);
        assert_eq!(p.y, 0.5);
        assert!(p.x >= 2.0 - EPS);
        assert!(v.x >= 0.0);
    }
}

#[cfg(test)]
mod shape_tests {
    use super::*;
    use std::f32::consts::FRAC_PI_4;

    #[test]
    fn forma_tilt_matches_three_euler_yxz() {
        // three.js: Euler(tilt, yaw, 0, "YXZ") = Ry(yaw) * Rx(tilt).
        let q = StaticShape::forma_rotation(0.7, 0.3);
        let expected = Quat::from_euler(glam::EulerRot::YXZ, 0.7, 0.3, 0.0);
        assert!(q.angle_between(expected) < 1e-6);
    }

    #[test]
    fn tilted_box_slope_contact() {
        // Ramp: 4 m long box tilted by 45° around X.
        let rotation = StaticShape::forma_rotation(0.0, -FRAC_PI_4);
        let ramp = StaticShape::OrientedBox {
            center: Vec3::ZERO,
            half: Vec3::new(2.0, 0.1, 2.0),
            rotation,
        };
        let up = rotation * Vec3::Y;
        let c = contact(Shape::Sphere { radius: 0.5 }, up * 0.5, &ramp).unwrap();
        assert!(c.normal.distance(up) < 1e-5);
        assert!((c.depth - 0.1).abs() < 1e-5);
        assert!(point_inside(Vec3::ZERO, &ramp));
        let t = ray_shape(up * 5.0, -up, &ramp).unwrap();
        assert!((t - 4.9).abs() < 1e-4);
        // Bounds contain all rotated corners.
        let b = ramp.bounds();
        for sx in [-1.0, 1.0] {
            for sy in [-1.0, 1.0] {
                for sz in [-1.0, 1.0] {
                    let corner = rotation * (Vec3::new(sx * 2.0, sy * 0.1, sz * 2.0));
                    assert!(b.contains(corner * 0.9999));
                }
            }
        }
    }

    #[test]
    fn rotated_capsule_queries() {
        let cap = StaticShape::Capsule {
            center: Vec3::ZERO,
            radius: 0.5,
            segment: 1.5,
            rotation: Quat::from_rotation_z(std::f32::consts::FRAC_PI_2),
        };
        assert!(point_inside(Vec3::X * 1.9, &cap));
        assert!(!point_inside(Vec3::Y, &cap));
        assert!((ray_shape(Vec3::X * 4.0, -Vec3::X, &cap).unwrap() - 2.0).abs() < 1e-5);
        assert!((ray_shape(Vec3::Z * 2.0, -Vec3::Z, &cap).unwrap() - 1.5).abs() < 1e-5);
        assert_eq!(ray_shape(Vec3::ZERO, Vec3::Y, &cap), Some(0.0));
        let c = contact(Shape::Sphere { radius: 0.5 }, Vec3::X * 2.25, &cap).unwrap();
        assert!((c.depth - 0.25).abs() < 1e-5 && c.normal.x > 0.99);
    }

    #[test]
    fn cylinder_side_cap_and_inside() {
        let cyl = StaticShape::Cylinder {
            center: Vec3::new(0.0, 1.0, 0.0),
            radius: 1.0,
            half_height: 1.0,
            rotation: Quat::IDENTITY,
        };
        let s = Shape::Sphere { radius: 0.5 };
        let side = contact(s, Vec3::new(1.3, 1.0, 0.0), &cyl).unwrap();
        assert_eq!(side.normal, Vec3::X);
        assert!((side.depth - 0.2).abs() < 1e-5);
        let cap = contact(s, Vec3::new(0.2, 2.4, 0.0), &cyl).unwrap();
        assert_eq!(cap.normal, Vec3::Y);
        assert!((cap.depth - 0.1).abs() < 1e-5);
        let rim = contact(s, Vec3::new(1.2, 2.2, 0.0), &cyl).unwrap();
        assert!(rim.normal.distance(Vec3::new(1.0, 1.0, 0.0).normalize()) < 1e-5);
        let inside = contact(s, Vec3::new(0.9, 1.0, 0.0), &cyl).unwrap();
        assert_eq!(inside.normal, Vec3::X);
        assert!((inside.depth - 0.6).abs() < 1e-5);
        assert!(contact(s, Vec3::new(2.0, 1.0, 0.0), &cyl).is_none());
        assert!(
            (ray_shape(Vec3::new(5.0, 1.0, 0.0), Vec3::NEG_X, &cyl).unwrap() - 4.0).abs() < 1e-5
        );
        assert!(
            (ray_shape(Vec3::new(0.0, 9.0, 0.0), Vec3::NEG_Y, &cyl).unwrap() - 7.0).abs() < 1e-5
        );
        assert!(ray_shape(Vec3::new(5.0, 3.0, 0.0), Vec3::NEG_X, &cyl).is_none());
    }

    #[test]
    fn invalid_shapes_report_codes() {
        let mut s = StaticColliders::default();
        let bad_q = StaticShape::OrientedBox {
            center: Vec3::ZERO,
            half: Vec3::ONE,
            rotation: Quat::from_xyzw(0.0, 0.0, 0.0, 2.0),
        };
        assert_eq!(s.try_add(bad_q), Err(ShapeError::InvalidSize));
        let nan = StaticShape::Cylinder {
            center: Vec3::NAN,
            radius: 1.0,
            half_height: 1.0,
            rotation: Quat::IDENTITY,
        };
        assert_eq!(s.try_add(nan).unwrap_err().code(), "COLLIDER_NON_FINITE");
        assert!(s.is_empty());
    }

    #[test]
    fn planar_span_ignores_slabs_and_overhead() {
        let mut s = StaticColliders::default();
        // 8 cm floor slab, a wall and a bridge deck 4 m up.
        s.add(StaticShape::Box {
            center: Vec3::new(0.0, 0.04, 0.0),
            half: Vec3::new(8.0, 0.04, 8.0),
            yaw: 0.0,
        });
        s.add(StaticShape::Box {
            center: Vec3::new(0.0, 4.5, 12.0),
            half: Vec3::new(8.0, 0.3, 3.0),
            yaw: 0.0,
        });
        let wall = s.add(StaticShape::Box {
            center: Vec3::new(0.0, 1.0, -12.0),
            half: Vec3::new(8.0, 1.0, 0.5),
            yaw: 0.0,
        });
        let car = Collider {
            planar: true,
            span: Some(PlanarSpan {
                base: 0.5,
                step: 0.3,
                height: 2.0,
            }),
            ..Collider::sphere(1.2)
        };
        for z in [8.5, 12.0] {
            let (mut p, mut v) = (Vec3::new(0.0, 0.5, z), Vec3::new(0.0, 0.0, -5.0));
            assert_eq!(s.resolve(&car, &mut p, &mut v), 0, "z={z}");
        }
        let (mut p, mut v) = (Vec3::new(0.0, 0.5, -10.8), Vec3::new(0.0, 0.0, -5.0));
        assert!(s.resolve(&car, &mut p, &mut v) >= 1);
        assert!(wall.is_some() && p.z > -10.8);
        // Without a span the slab edge blocks (phase-1 behaviour).
        let (mut p, mut v) = (Vec3::new(0.0, 0.5, 8.5), Vec3::new(0.0, 0.0, -5.0));
        let plain = Collider {
            planar: true,
            ..Collider::sphere(1.2)
        };
        assert!(s.resolve(&plain, &mut p, &mut v) >= 1);
        assert!(p.z > 8.5);
    }

    #[test]
    fn terrain_in_resolve_raycast_and_hash() {
        let mut s = StaticColliders::default();
        let flat = Heightfield::new(
            3,
            3,
            10.0,
            glam::Vec2::new(-10.0, -10.0),
            vec![1.0; 9],
            None,
        )
        .unwrap();
        s.set_terrain(Some(flat));
        let (mut p, mut v) = (Vec3::new(0.0, 1.2, 0.0), Vec3::new(1.0, -5.0, 0.0));
        let n = s.resolve(
            &Collider {
                restitution: 0.0,
                ..Collider::sphere(0.5)
            },
            &mut p,
            &mut v,
        );
        assert_eq!(n, 1);
        assert!((p.y - 1.5).abs() < 1e-5 && v.y.abs() < 1e-5 && v.x == 1.0);
        // Planar colliders ignore the terrain.
        let (mut p, mut v) = (Vec3::new(0.0, 1.2, 0.0), Vec3::ZERO);
        assert_eq!(
            s.resolve(
                &Collider {
                    planar: true,
                    ..Collider::sphere(0.5)
                },
                &mut p,
                &mut v
            ),
            0
        );
        let hit = s
            .raycast(Vec3::new(0.0, 5.0, 0.0), Vec3::NEG_Y, 10.0)
            .unwrap();
        assert_eq!(hit.id, ColliderId::TERRAIN);
        assert!((hit.distance - 4.0).abs() < 1e-5);
        let mut a = crate::hash::Fnv1a::new();
        s.hash_into(&mut a);
        s.set_terrain(None);
        let mut b = crate::hash::Fnv1a::new();
        s.hash_into(&mut b);
        assert_ne!(a.finish(), b.finish());
    }
}
