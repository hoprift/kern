//! Static ground bindings. Indices follow the actual order of registered solids.
use crate::{
    collision::{StaticColliders, ray_shape},
    hash::Fnv1a,
};
use glam::{Vec3, Vec3Swizzles};

#[derive(Debug, Clone)]
pub(crate) struct Ground {
    // friction, rolling coefficient, navigation bits
    solids: Vec<[f32; 3]>,
    palette: Vec<[f32; 2]>,
    layers: Vec<u8>,
    // ax,az,width,bx,bz,width,friction,rolling,road index,bridge
    roads: Vec<[f32; 10]>,
    digest: u64,
    active: bool,
}

impl Ground {
    pub fn new(
        world: &StaticColliders,
        solids: &[f32],
        palette: &[f32],
        layers: &[u8],
        roads: &[f32],
    ) -> Option<Self> {
        if solids.len() != world.len() * 3
            || !palette.len().is_multiple_of(2)
            || !roads.len().is_multiple_of(10)
            || !solids
                .iter()
                .chain(palette)
                .chain(roads)
                .all(|x| x.is_finite())
        {
            return None;
        }
        let n = world.terrain().map_or(0, |t| {
            let (x, z, _, _) = t.dims();
            x as usize * z as usize
        });
        if layers.len() != 3 * n
            || layers[..2 * n]
                .iter()
                .any(|i| *i as usize >= palette.len() / 2)
        {
            return None;
        }
        let mut hash = Fnv1a::new();
        for a in [solids, palette, roads] {
            hash.write_u64(a.len() as u64);
            hash.write_f32s(a)
        }
        for a in layers.chunks(8) {
            let mut bytes = [0; 8];
            bytes[..a.len()].copy_from_slice(a);
            hash.write_u64(u64::from_le_bytes(bytes))
        }
        let active = palette.iter().any(|x| *x >= 0.)
            || solids
                .as_chunks::<3>()
                .0
                .iter()
                .any(|s| s[0] >= 0. || s[1] >= 0.)
            || roads
                .as_chunks::<10>()
                .0
                .iter()
                .any(|s| s[6] >= 0. || s[7] >= 0.);
        Some(Self {
            active,
            digest: hash.finish(),
            solids: solids.as_chunks::<3>().0.to_vec(),
            palette: palette.as_chunks::<2>().0.to_vec(),
            layers: layers.to_vec(),
            roads: roads.as_chunks::<10>().0.to_vec(),
        })
    }
    pub fn digest(&self) -> u64 {
        self.digest
    }
    fn road(&self, p: Vec3, clearance: f32) -> Option<&[f32; 10]> {
        self.roads.iter().find(|r| {
            let d = glam::Vec2::new(r[3] - r[0], r[4] - r[1]);
            let q = p.xz() - glam::Vec2::new(r[0], r[1]);
            let u = (q.dot(d) / d.length_squared().max(1e-10)).clamp(0., 1.);
            (q - u * d).length() + clearance <= 0.5 * (r[2] + u * (r[5] - r[2]))
        })
    }
    fn support(&self, world: &StaticColliders, p: Vec3) -> Option<(usize, f32)> {
        let mut best = None;
        for (i, s) in world.iter().enumerate() {
            let a = s.bounds;
            if p.x < a.min.x
                || p.x > a.max.x
                || p.z < a.min.z
                || p.z > a.max.z
                || a.max.y < p.y - 0.31
                || a.min.y > p.y + 0.31
            {
                continue;
            }
            let origin = Vec3::new(p.x, a.max.y + 0.1, p.z);
            if let Some(d) = ray_shape(origin, -Vec3::Y, &s.shape) {
                let h = origin.y - d;
                if (h - p.y).abs() <= 0.31 && best.is_none_or(|(_, y)| h > y) {
                    best = Some((i, h))
                }
            }
        }
        best
    }
    pub fn contact(&self, world: &StaticColliders, p: Vec3) -> [f32; 2] {
        if !self.active {
            return [-1.; 2];
        }
        if let Some((i, _)) = self.support(world, p) {
            let s = self.solids[i];
            return [s[0], s[1]];
        }
        if let Some(t) = world.terrain()
            && t.inside(p.x, p.z)
            && !t.is_hole(p.x, p.z)
            && (t.height_at(p.x, p.z) - p.y).abs() <= 0.31
        {
            if let Some(r) = self.road(p, 0.)
                && r[9] == 0.
            {
                return [r[6], r[7]];
            }
            let (nx, nz, cell, origin) = t.dims();
            let uv = ((p.xz() - origin) / cell).round();
            let i = uv.y as usize * nx as usize + uv.x as usize;
            let n = nx as usize * nz as usize;
            let layer = usize::from(self.layers[2 * n + i] > 127);
            return self.palette[self.layers[layer * n + i] as usize];
        }
        [-1.; 2]
    }
    // floor height, support index, blocking index, road index, bridge
    pub fn probe(&self, world: &StaticColliders, p: Vec3, r: f32, h: f32) -> [f32; 5] {
        let support = self.support(world, p);
        let y = support.map(|(_, y)| y).or_else(|| {
            world
                .terrain()
                .filter(|t| t.inside(p.x, p.z) && !t.is_hole(p.x, p.z))
                .map(|t| t.height_at(p.x, p.z))
        });
        let bottom = y.unwrap_or(p.y);
        // Conservative bounds for clearance, including overhead obstacles.
        let blocker = world.iter().enumerate().position(|(i, s)| {
            let b = s.bounds;
            self.solids[i][2] as u8 & 4 != 0
                && b.min.y < bottom + h
                && b.max.y > bottom + 0.03
                && p.x + r >= b.min.x
                && p.x - r <= b.max.x
                && p.z + r >= b.min.z
                && p.z - r <= b.max.z
        });
        let road = self.road(p, r);
        [
            y.unwrap_or(f32::NAN),
            support.map_or(-1., |(i, _)| i as f32),
            blocker.map_or(-1., |i| i as f32),
            road.map_or(-1., |s| s[8]),
            road.map_or(0., |s| s[9]),
        ]
    }
}
