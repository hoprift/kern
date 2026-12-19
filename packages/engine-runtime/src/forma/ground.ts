import type { Material, Profile } from './profile.ts'
import type { Vec3 } from './package.ts'
import { coefficients, materialFor } from '../materials.ts'

export interface Agent {
    mode: 'walk' | 'drive'
    radius: number
    height: number
    // Additional dynamic obstacles supplied by the caller.
    blockers?: { center: Vec3; radius: number; height: number }[]
}
export interface Probes {
    probe_ground(points: Float32Array, radius: number, height: number): Float32Array
    ground_path(values: Float32Array, radius: number, goal: Float32Array): Float32Array
}
export interface GroundPacket {
    set_ground(solids: Float32Array, palette: Float32Array, layers: Uint8Array, roads: Float32Array): boolean
}
export function solids(p: Profile) {
    const c = p.colliders.filter((c) => !c.trigger && c.shape !== 'heightfield')
    const box = (x: (typeof c)[number]) => x.shape === 'box' && !x.q && !x.tilt
    return [...c.filter(box), ...c.filter((x) => !box(x))]
}

export function installGround(raw: GroundPacket, p: Profile, presets = false) {
    const values = (m?: Material) => coefficients(m, presets)
    const { surfaces: s, nav } = p
    const lookup = new Map(s.materials.map((m) => [m.id, m]))
    const bound = new Map(s.colliders.map((c) => [c.id, lookup.get(c.surface)]))
    const blocked = new Set(nav.obstacles)
    const statics = solids(p).flatMap((c) => [...values(bound.get(c.id)), blocked.has(c.id) ? 4 : 0])
    const palette = s.terrain?.palette.flatMap((id) => values(lookup.get(id))) ?? []
    const segments = p.roads.flatMap((road, i) => {
        const id = s.roads.find((a) => a.id === road.id)!.surface
        const coeff = values(id === 'water' ? undefined : lookup.get(id))
        return road.points.slice(1).flatMap(([x, , z, w, b], j) => {
            const a = road.points[j]
            return [a[0], a[2], a[3], x, z, w, ...coeff, i, b || a[4]]
        })
    })
    if (
        !raw.set_ground(
            Float32Array.from(statics),
            Float32Array.from(palette),
            p.terrain?.materials ?? new Uint8Array(),
            Float32Array.from(segments)
        )
    )
        throw Error('GROUND_INVALID')
}

export function terrainMaterial(p: Profile, x: number, z: number) {
    const t = p.terrain
    if (!t) return
    const u = (x - t.origin[0]) / t.cell,
        v = (z - t.origin[1]) / t.cell
    if (u < 0 || v < 0 || u > t.nx - 1 || v > t.nz - 1) return
    const n = t.nx * t.nz,
        k = Math.round(v) * t.nx + Math.round(u)
    const palette = p.surfaces.terrain!.palette
    const a = palette[t.materials[k]],
        b = palette[t.materials[k + n]],
        weight = t.materials[k + 2 * n] / 255
    return { a, b, weight, id: weight > 0.5 ? b : a, k }
}
function contains(points: [number, number][], x: number, z: number) {
    let inside = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [u, v] = points[i],
            [a, b] = points[j]
        if (v > z !== b > z && x < ((a - u) * (z - v)) / (b - v) + u) inside = !inside
    }
    return inside
}
/** Bake the authored terrain mask and water exclusions once per setup. */
export function patrolMask(p:Profile){
    const t=p.terrain
    if(!t)throw Error('Forma-Gegner benötigen einen Terrainexport')
    const mask=t.walkable.slice()
    for(let i=0;i<mask.length;i++){
        const x=t.origin[0]+i%t.nx*t.cell,z=t.origin[1]+Math.floor(i/t.nx)*t.cell
        const wet=p.water&&((p.water.sea!==null&&t.heights[i]<p.water.sea)||p.water.bodies.some(b=>t.heights[i]<=b.level&&contains(b.points,x,z)))
        if(wet||terrainMaterial(p,x,z)?.id==='water')mask[i]=0
    }
    return mask
}
function inRect(r: { min: number[]; size: number[] }, x: number, z: number) {
    return x >= r.min[0] && z >= r.min[1] && x <= r.min[0] + r.size[0] && z <= r.min[1] + r.size[1]
}
export class GroundQueries {
    private p: Profile
    private ids: string[]
    private raw: () => Probes
    private materialById: Map<string, Material>
    constructor(p: Profile, raw: () => Probes) {
        this.p = p
        this.raw = raw
        this.ids = solids(p).map((s) => s.id)
        this.materialById = new Map(p.surfaces.materials.map((m) => [m.id, m]))
    }
    material(source: 'road' | 'collider' | 'material', id: string) {
        return this.materialById.get(
            source === 'material'
                ? id
                : (this.p.surfaces[source === 'road' ? 'roads' : 'colliders'].find((x) => x.id === id)
                      ?.surface ?? '')
        )
    }
    // Match the centre-point support order used by Ground::contact, without navigation filters.
    feedback(x: number, feet: number, z: number) {
        return this.feedbackAt(x,feet,z,this.raw().probe_ground(Float32Array.of(x, feet, z), 0, 0),0)
    }
    feedbackAt(x: number, feet: number, z: number, hits: Float32Array, offset: number) {
        const y = hits[offset], solid = hits[offset+1], road = hits[offset+3], bridge = hits[offset+4]
        if (!Number.isFinite(y) || Math.abs(y - feet) > 0.31) return
        const slot = solid >= 0 ? this.material('collider', this.ids[solid])?.id
            : road >= 0 && !bridge ? this.material('road', this.p.roads[road].id)?.id
            : terrainMaterial(this.p, x, z)?.id
        return slot ? materialFor(slot) : undefined
    }
    // Topology only. The outside node does not guarantee spatial reachability.
    portals(start: string, end: string) {
        const { nodes, edges } = this.p.nav
        if (!nodes.includes(start) || !nodes.includes(end)) return null
        const queue = [{ id: start, path: [] as typeof edges }],
            seen = new Set([start])
        for (const { id, path } of queue) {
            if (id === end) return path
            for (const e of edges) {
                const next = e.a === id ? e.b : e.b === id ? e.a : null
                if (next && !seen.has(next)) {
                    seen.add(next)
                    queue.push({ id: next, path: [...path, e] })
                }
            }
        }
        return null
    }
    private samples(points: Vec3[], agent: Agent) {
        const { mode, radius, height, blockers = [] } = agent
        if (
            ![radius, height].every((x) => Number.isFinite(x) && x > 0) ||
            points.some((p) => !p.every(Number.isFinite))
        )
            throw Error('AGENT_INVALID')
        const raw = this.raw().probe_ground(Float32Array.from(points.flat()), radius, height)
        if (raw.length !== points.length * 5) throw Error('GROUND_MISSING')
        const p = this.p,
            { nav, water } = p
        return points.map(([x, feet, z], i) => {
            const [y, solid, obstacle, roadIndex, bridge] = raw.subarray(i * 5, i * 5 + 5)
            const ground = this.ids[solid],
                obstruction = this.ids[obstacle]
            const road = p.roads[roadIndex]?.id
            const corridor = nav.corridors?.roads.find((r) => r.id === road)
            const terrain = terrainMaterial(p, x, z)
            const room = nav.rooms.find(
                (r) =>
                    Math.abs(r.y - feet) <= 0.35 && inRect(r, x, z) && !r.voids?.some((v) => inRect(v, x, z))
            )
            const wet =
                water &&
                ((water.sea !== null && y < water.sea) ||
                    water.bodies.some((b) => y <= b.level && contains(b.points, x, z)) ||
                    water.rivers.includes(road))
            const material = ground
                ? this.material('collider', ground)
                : wet
                  ? this.material('material', p.surfaces.terrain!.water)
                  : road
                    ? this.material('road', road)
                    : terrain
                      ? this.material('material', terrain.id)
                      : undefined
            const dynamic = blockers.some(
                (b) =>
                    b.center[1] < feet + height &&
                    b.center[1] + b.height > feet &&
                    Math.hypot(x - b.center[0], z - b.center[2]) <= b.radius + radius
            )
            let reason = 'ok'
            if (obstruction || dynamic || corridor?.obstacle) reason = 'blocked'
            else if (bridge && !ground) reason = 'bridge-without-support'
            else if (wet && !ground) reason = 'water'
            else if (!Number.isFinite(y)) reason = terrain ? 'hole' : 'unknown'
            else if (ground && !(mode === 'walk' ? nav.walkable : nav.drivable).includes(ground))
                reason = 'restricted'
            else if (!ground && terrain && !p.terrain!.walkable[terrain.k]) reason = 'slope-or-mask'
            else if (!ground && mode === 'drive' && !corridor?.drivable) reason = 'no-drive-data'
            else if (!ground && mode === 'walk' && corridor && !corridor.walkable) reason = 'restricted'
            return {
                ok: reason === 'ok',
                reason,
                y,
                ground,
                obstruction,
                road,
                bridge: Boolean(bridge),
                material,
                terrain,
                room: room?.id,
            }
        })
    }
    at(point: Vec3, agent: Agent) {
        return this.samples([point], agent)[0]
    }
    /** Local metre grid, plus half-cell edge tests. The last segment is checked separately. */
    path(from: Vec3, to: Vec3, agent: Agent): Vec3[] {
        const dx = Math.round(to[0] - from[0]),
            dz = Math.round(to[2] - from[2])
        const r = Math.max(Math.abs(dx), Math.abs(dz)) + 3
        if (!Number.isSafeInteger(r) || r > 64) throw Error('PATH_RANGE')
        const points: Vec3[] = []
        for (let z = -r; z <= r; z += 0.5)
            for (let x = -r; x <= r; x += 0.5) points.push([from[0] + x, from[1], from[2] + z])
        const cells = this.samples(points, agent)
        const values = Float32Array.from(cells.map((c) => (c.ok ? c.y : NaN)))
        const flat = this.raw().ground_path(values, r, new Float32Array([dx, dz]))
        if (!flat.length) return []
        const path: Vec3[] = []
        for (let i = 0; i < flat.length; i += 3)
            path.push([from[0] + flat[i], flat[i + 1], from[2] + flat[i + 2]])
        const last = path.at(-1)!
        const end = this.at(to, agent)
        if (
            !end.ok ||
            Math.abs(last[1] - end.y) > 0.45 ||
            Math.abs(end.y - to[1]) > 0.45 ||
            Math.abs(path[0][1] - from[1]) > 0.45
        )
            return []
        if (last[0] !== to[0] || last[2] !== to[2]) {
            if (!this.at([(to[0] + last[0]) / 2, end.y, (to[2] + last[2]) / 2], agent).ok) return []
            path.push([to[0], end.y, to[2]])
        }
        return path
    }
}
