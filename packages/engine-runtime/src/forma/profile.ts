import type { FormaManifest, FormaCollider, FormaMarker, WorldExpectation, Vec3 } from './package.ts'
import type { TerrainHeights } from '../collision.ts'

type Pair = [number, number]
type Rect = { min: Pair; size: Pair }
type Binding = { id: string; surface: string }
export type Material = { id: string; friction?: number; rollingResistance?: number }
type Corridor = { id: string; walkable: boolean; drivable: boolean; obstacle: boolean }
export interface Profile {
    colliders: FormaCollider[]
    markers: FormaMarker[]
    nav: {
        nodes: string[]
        edges: { a: string; b: string; kind: string; via: string; at: Vec3 }[]
        rooms: (Rect & { id: string; y: number; voids?: Rect[] })[]
        walkable: string[]
        drivable: string[]
        obstacles: string[]
        corridors?: { file: string; roads: Corridor[] }
        terrain?: { walkable: string; slopeLimit: number; nx: number; nz: number; cell: number; origin: Pair }
    }
    surfaces: {
        version: number
        materials: Material[]
        colliders: Binding[]
        roads: Binding[]
        terrain?: { palette: string[]; file: string; water: string }
    }
    roads: { id: string; kind: string; points: [number, number, number, number, number][] }[]
    water?: { sea: number | null; bodies: { id: string; points: Pair[]; level: number }[]; rivers: string[] }
    terrain?: TerrainHeights & { walkable: Uint8Array; materials: Uint8Array }
}
export class PackError extends Error {
    code: string
    file: string
    id: string
    constructor(code: string, file: string, id = '') {
        super([code, file, id].join(' '))
        Object.assign(this, { name: 'PackError' })
        this.code = code
        this.file = file
        this.id = id
    }
}
export function check(value: unknown, code: string, file = 'manifest.json', id = ''): asserts value {
    if (!value) throw new PackError(code, file, id)
}
export async function sha(bytes: ArrayBuffer) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
        b.toString(16).padStart(2, '0')
    ).join('')
}
export function worldKey(map: { world: { id: string; revision: number }; manifestHash?: string }) {
    return map.world.id + '@' + map.world.revision + (map.manifestHash ? '#' + map.manifestHash : '')
}
export function pins(map: {
    world: { id: string; revision: number }
    manifestHash?: string
    sourceHash?: string
    assets?: Record<string, number>
}): WorldExpectation {
    return {
        worldId: map.world.id,
        revision: map.world.revision,
        manifestHash: map.manifestHash,
        sourceHash: map.sourceHash,
        assets: Object.entries(map.assets ?? {}).map(([id, revision]) => ({ id, revision })),
    }
}
const safe = (p: string) =>
    typeof p === 'string' && p.split('/').every((part) => /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(part))
const finite = (x: number) => Number.isFinite(x) && Number.isFinite(Math.fround(x))
const vec = (v: number[], n = 3) => Array.isArray(v) && v.length === n && v.every(finite)
function index(rows: { id: string }[], file: string) {
    check(Array.isArray(rows), 'LIST_INVALID', file)
    const seen = new Set<string>()
    for (const row of rows) {
        check(typeof row?.id === 'string' && row.id.length, 'ID_INVALID', file)
        check(!seen.has(row.id), 'ID_DUPLICATE', file, row.id)
        seen.add(row.id)
    }
    return seen
}
export function header(m: FormaManifest, expect: WorldExpectation) {
    check(m.format === 'forma.world.pack' && [1, 2].includes(m.version), 'PACK_VERSION')
    check(!m.terrain?.patch, 'TERRAIN_PATCH')
    check(
        Array.isArray(m.files) &&
            m.files.length <= 16384 &&
            m.files.every(safe) &&
            new Set(m.files).size === m.files.length,
        'PACK_PATH'
    )
    if (m.version === 2)
        for (const f of m.files)
            if (f !== 'manifest.json') check(/^[a-f0-9]{64}$/.test(m.hashes?.[f] ?? ''), 'HASH_MISSING', f)
    if (m.version === 2)
        check(
            Object.keys(m.hashes ?? {}).every((f) => m.files!.includes(f) && f !== 'manifest.json'),
            'HASH_UNLISTED'
        )
    if (m.kern === undefined) return
    check(m.colliders?.file === 'colliders.json', 'COLLIDER_FILE')
    check(m.kern?.version === 1 && m.version === 2, 'PROFILE_VERSION')
    check(m.units === 'm' && m.up === 'y' && m.export?.reproducible, 'PACK_UNITS')
    for (const f of [
        'manifest.json',
        'world.json',
        'world.glb',
        'markers.json',
        'colliders.json',
        'surfaces.json',
        'nav.json',
        'lights.json',
    ])
        check(m.files.includes(f), 'FILE_MISSING', f)
    check(
        m.world?.id &&
            Number.isSafeInteger(m.world.revision) &&
            m.world.revision >= 0 &&
            m.source?.world === m.world.id &&
            m.source.revision === m.world.revision &&
            m.source.worldHash === m.hashes?.['world.json'],
        'SOURCE_INVALID'
    )
    check(
        (!expect.worldId || m.world.id === expect.worldId) &&
            (expect.revision === undefined || m.world.revision === expect.revision) &&
            (!expect.sourceHash || expect.sourceHash === m.source.worldHash),
        'PIN_MISMATCH'
    )
    const a = m.dependencies?.assets
    check(a, 'DEPENDENCIES_MISSING')
    index(a, 'manifest.json')
    for (const x of a)
        check(
            x.revision === undefined
                ? x.key === 'preset:' + x.id
                : Number.isSafeInteger(x.revision) && x.revision > 0 && x.key === x.id + '@' + x.revision,
            'ASSET_REVISION',
            'manifest.json',
            x.id
        )
    for (const pin of expect.assets ?? [])
        check(
            a.some((x) => x.id === pin.id && x.revision === pin.revision),
            'ASSET_REVISION_MISMATCH',
            'manifest.json',
            pin.id
        )
}
export function profile(m: FormaManifest, files: Map<string, ArrayBuffer>, deferred?: Map<string, number>): Profile {
    const bytes = (f: string, n?: number) => {
        const b = files.get(f)
        check(b, 'FILE_MISSING', f)
        check(n === undefined || n === b.byteLength, 'SIZE_MISMATCH', f)
        return b
    }
    function json(f: string) {
        const b = bytes(f)
        try {
            return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b))
        } catch {
            throw new PackError('JSON_INVALID', f)
        }
    }
    const cf = 'colliders.json',
        mf = 'markers.json',
        nf = 'nav.json',
        sf = 'surfaces.json'
    const doc = json('world.json'),
        co = json(cf),
        mk = json(mf)
    check(
        doc.format === 'forma.world' &&
            doc.version === 1 &&
            doc.id === m.world.id &&
            doc.revision === m.world.revision,
        'SOURCE_INVALID',
        'world.json'
    )
    for (const [name, b] of files)
        if (name.endsWith('.glb')) {
            const v = new DataView(b)
            check(
                b.byteLength >= 12 &&
                    v.getUint32(0, true) === 0x46546c67 &&
                    v.getUint32(4, true) === 2 &&
                    v.getUint32(8, true) === b.byteLength,
                'GLB_INVALID',
                name
            )
        }
    check(co.units === 'm' && co.up === 'y' && mk.units === 'm', 'PACK_UNITS', cf)
    const p: Profile = {
        colliders: co.colliders,
        markers: mk.markers,
        nav: json(nf),
        surfaces: json(sf),
        roads: [],
    }
    const { colliders, markers, nav, surfaces: s } = p
    index(colliders, cf)
    index(markers, mf)
    const solid = new Set<string>(),
        fields = colliders.filter((c) => c.shape === 'heightfield')
    check(fields.length === Number(!!m.terrain), 'TERRAIN_COUNT', cf)
    check(
        m.colliders?.total === colliders.length &&
            m.colliders.count === colliders.length - fields.length &&
            m.colliders.manual! + m.colliders.auto! === m.colliders.count,
        'COLLIDER_COUNT_MISMATCH',
        cf
    )
    for (const c of colliders) {
        check(c.trigger === undefined || typeof c.trigger === 'boolean', 'TRIGGER_INVALID', cf, c.id)
        if (c.shape === 'heightfield') {
            check(!c.trigger && !('stride' in c), 'CHUNK_UNSUPPORTED', cf, c.id)
            continue
        }
        if (!c.trigger) solid.add(c.id)
        check(
            [c.yaw ?? 0, c.tilt ?? 0].every(finite) &&
                (!c.q || (vec(c.q, 4) && Math.abs(Math.hypot(...c.q) - 1) < 0.001)),
            'ROTATION_INVALID',
            cf,
            c.id
        )
        if (c.shape === 'convex') {
            const a = c.points
            check(a && a.length >= 4 && a.length <= 64 && a.every((v) => vec(v)), 'HULL_INVALID', cf, c.id)
            const [x, y, z] = a[0]
            check(
                a.some(([i, j, k]) =>
                    a.some(([u, v, w]) =>
                        a.some(
                            ([l, h, g]) =>
                                Math.abs(
                                    (i - x) * ((v - y) * (g - z) - (w - z) * (h - y)) -
                                        (j - y) * ((u - x) * (g - z) - (w - z) * (l - x)) +
                                        (k - z) * ((u - x) * (h - y) - (v - y) * (l - x))
                                ) > 1e-10
                        )
                    )
                ),
                'HULL_DEGENERATE',
                cf,
                c.id
            )
        } else {
            check(
                ['box', 'sphere', 'cylinder', 'capsule'].includes(c.shape),
                'COLLIDER_UNSUPPORTED',
                cf,
                c.id
            )
            check(
                c.c &&
                    vec(c.c) &&
                    c.s &&
                    vec(c.s) &&
                    c.s.every((x) => x > 0) &&
                    (c.shape !== 'capsule' || (c.s[1] >= 2 * c.s[0] && c.s[2] === c.s[0])) &&
                    (c.shape !== 'sphere' || c.s.every((x) => x === c.s![0])),
                'COLLIDER_INVALID',
                cf,
                c.id
            )
        }
    }
    const rooms = index(nav.rooms, nf)
    for (const k of markers) {
        check(
            /^[\w-]{1,64}$/.test(k.id) &&
                vec(k.position) &&
                finite(k.yaw ?? 0) &&
                (!k.room || rooms.has(k.room)) &&
                (!k.size || (vec(k.size) && k.size.every((x) => x > 0))) &&
                (!k.tags || (Array.isArray(k.tags) && k.tags.every((t) => typeof t === 'string'))) &&
                Object.values(k.data ?? {}).every(
                    (x) =>
                        typeof x === 'string' ||
                        typeof x === 'boolean' ||
                        (typeof x === 'number' && finite(x))
                ),
            'MARKER_INVALID',
            mf,
            k.id
        )
        if (k.kind === 'goal' || k.kind === 'trigger' || (k.kind === 'checkpoint' && k.size)) {
            const zone = colliders.find((c) => c.id === k.id),
                size = k.size ?? [2, 2, 2]
            check(
                zone?.trigger &&
                    zone.shape === 'box' &&
                    size.every(
                        (x, i) =>
                            x === zone.s![i] &&
                            Math.abs(k.position[i] + (i === 1 ? x / 2 : 0) - zone.c![i]) < 0.001
                    ) &&
                    zone.yaw === (k.yaw ?? 0),
                'ZONE_INVALID',
                mf,
                k.id
            )
        }
    }
    check(s.version === 1, 'SURFACE_VERSION', sf)
    const materials = index(s.materials, sf)
    for (const a of s.materials)
        for (const x of [a.friction, a.rollingResistance])
            check(x === undefined || (finite(x) && x >= 0), 'MATERIAL_INVALID', sf, a.id)
    const nodes = new Set(nav.nodes)
    check(
        nodes.size === nav.nodes.length && nodes.has('outside') && nodes.size === rooms.size + 1,
        'NAV_NODES',
        nf
    )
    for (const r of nav.rooms)
        check(
            nodes.has(r.id) &&
                finite(r.y) &&
                [r, ...(r.voids ?? [])].every(
                    (v) => vec(v.min, 2) && vec(v.size, 2) && v.size.every((x) => x > 0)
                ),
            'NAV_ROOM',
            nf,
            r.id
        )
    for (const e of nav.edges) check(nodes.has(e.a) && nodes.has(e.b) && vec(e.at), 'NAV_EDGE', nf, e.via)
    for (const set of [nav.walkable, nav.drivable, nav.obstacles]) {
        check(Array.isArray(set) && new Set(set).size === set.length, 'NAV_LIST', nf)
        for (const id of set) check(solid.has(id), 'NAV_REFERENCE', nf, id)
    }
    if (m.terrain) {
        const tf = 'terrain/manifest.json',
            t = json(tf),
            h = fields[0],
            n = t.nx * t.nz
        check(
            m.terrain.manifest === tf &&
                t.format === 'forma.terrain' &&
                t.version === 1 &&
                t.units === 'm' &&
                t.up === 'y' &&
                !t.patch,
            'TERRAIN_VERSION',
            tf
        )
        check(
            [t.nx, t.nz].every((x) => Number.isSafeInteger(x) && x >= 2) &&
                n <= 16777216 &&
                finite(t.cell) &&
                t.cell > 0 &&
                vec(t.origin, 2) &&
                [h, nav.terrain].every(
                    (r) =>
                        r &&
                        r.nx === t.nx &&
                        r.nz === t.nz &&
                        r.cell === t.cell &&
                        r.origin?.every((x, i) => x === t.origin[i])
                ),
            'TERRAIN_GRID',
            tf
        )
        const file = (key: string) => {
            check(safe(t.files[key]), 'PACK_PATH', tf, key)
            return 'terrain/' + t.files[key]
        }
        check(
            h.file === file('heights') &&
                h.holes === (t.files.holes ? file('holes') : undefined) &&
                nav.terrain?.walkable === file('walkable') &&
                finite(nav.terrain.slopeLimit) &&
                nav.terrain.slopeLimit >= 0 &&
                nav.terrain.slopeLimit <= 90 &&
                s.terrain?.file === file('materials') &&
                materials.has(s.terrain.water),
            'TERRAIN_REFERENCE',
            tf
        )
        const palette = s.terrain.palette
        check(
            palette.length > 0 &&
                palette.length === t.materials.length &&
                palette.every((id, i) => materials.has(id) && t.materials[i].id === id),
            'PALETTE_INVALID',
            sf
        )
        const heights = new Float32Array(bytes(h.file, n * 4)),
            walkable = new Uint8Array(bytes(file('walkable'), n)),
            layers = new Uint8Array(bytes(file('materials'), 3 * n)),
            holes = h.holes ? new Uint8Array(bytes(h.holes, (t.nx - 1) * (t.nz - 1))) : null
        check(heights.every(finite), 'HEIGHT_INVALID', h.file)
        check(
            layers.subarray(0, 2 * n).every((x) => x < palette.length),
            'PALETTE_INDEX',
            s.terrain.file
        )
        check(walkable.every((x) => x <= 1) && (!holes || holes.every((x) => x <= 1)), 'MASK_INVALID', tf)
        check(Number.isSafeInteger(t.chunk) && t.chunk > 0 && t.chunk <= 4096, 'CHUNK_INVALID', tf)
        const cols = Math.ceil((t.nx - 1) / t.chunk),
            rows = Math.ceil((t.nz - 1) / t.chunk)
        check(
            t.grid?.[0] === cols && t.grid[1] === rows && Object.keys(t.chunks).length === cols * rows,
            'CHUNK_GRID',
            tf
        )
        for (let j = 0; j < rows; j++)
            for (let i = 0; i < cols; i++)
                check(typeof t.chunks[i + '_' + j] === 'string', 'CHUNK_MISSING', tf, i + '_' + j)
        for (const key of Object.keys(t.chunks)) {
            const path = 'terrain/chunks/' + key + '.bin'
            const size = 7 * (t.chunk + 1) ** 2 + t.chunk ** 2
            if (deferred) {
                check(m.files?.includes(path), 'FILE_MISSING', path)
                deferred.set(path, size)
            } else bytes(path, size)
        }
        p.terrain = {
            nx: t.nx,
            nz: t.nz,
            cell: t.cell,
            origin: t.origin,
            heights,
            holes,
            walkable,
            materials: layers,
        }
        p.roads = json(file('roads')).roads
        p.water = json(file('water'))
        check(
            p.water &&
                (p.water.sea === null || finite(p.water.sea)) &&
                p.water.bodies.every(
                    (b) => finite(b.level) && b.points.length >= 3 && b.points.every((v) => vec(v, 2))
                ),
            'WATER_INVALID',
            file('water')
        )
        for (const r of p.roads)
            check(
                r.points.length >= 2 &&
                    r.points.every((v) => vec(v, 5) && v[3] > 0 && (v[4] === 0 || v[4] === 1)),
                'ROAD_INVALID',
                file('roads'),
                r.id
            )
    }
    const roads = index(p.roads, 'terrain/roads.json')
    if (p.water) {
        index(p.water.bodies, 'terrain/water.json')
        for (const id of p.water.rivers) check(roads.has(id), 'WATER_REFERENCE', 'terrain/water.json', id)
    }
    check(!roads.size || nav.corridors, 'ROAD_REFERENCE', nf)
    if (nav.corridors) {
        check(
            nav.corridors.file === 'terrain/roads.json' &&
                index(nav.corridors.roads, nf).size === roads.size &&
                nav.corridors.roads.every(
                    (r) =>
                        roads.has(r.id) &&
                        [r.walkable, r.drivable, r.obstacle].every((v) => typeof v === 'boolean')
                ),
            'ROAD_REFERENCE',
            nf
        )
    }
    for (const [list, ids] of [
        [s.colliders, solid],
        [s.roads, roads],
    ] as const) {
        check(index(list, sf).size === ids.size, 'SURFACE_COUNT', sf)
        for (const r of list) check(ids.has(r.id) && materials.has(r.surface), 'SURFACE_REFERENCE', sf, r.id)
    }
    return p
}
