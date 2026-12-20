/** Server -> observer only. Never accept these packets as player input. */
const groups = ['attributes', 'effects', 'cooldowns', 'inventory'] as const
type Group = typeof groups[number]
type Vector = readonly [number, number, number]
type Stats = Readonly<Record<string, number>>
export type ReplicaFields = Partial<Record<Group, readonly string[]>>
export type ReplicaEntity = { position: Vector } & Partial<Record<Group, Stats>>
export type ReplicaState = Record<string, ReplicaEntity>
export interface ReplicaPacket {
    version: 1
    stream: string
    tick: number
    base: number | null
    changes: Record<string, Partial<ReplicaEntity> | null>
}

const maxEntities = 512
const id = (v: string) => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(v)
    && !Object.hasOwn(Object.prototype, v)
const validTick = (v: number) => Number.isSafeInteger(v) && v >= 0
function record(v: unknown): v is Record<string, unknown> {
    return !!v && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v))
}
function configure(stream: string, fields: ReplicaFields) {
    if (!id(stream) || !record(fields) || Object.keys(fields).some(k => !groups.includes(k as Group)))
        throw Error('Invalid replica configuration')
    const selected = new Map<Group, Set<string>>()
    for (const group of groups) {
        const keys = fields[group]
        if (keys === undefined) continue
        if (!Array.isArray(keys) || keys.length > 32 || !keys.every(id) || new Set(keys).size !== keys.length)
            throw Error('Invalid replica fields')
        if (keys.length) selected.set(group, new Set(keys))
    }
    return selected
}

function vector(v: unknown): Vector {
    if (!Array.isArray(v) || v.length !== 3 || ![v[0], v[1], v[2]].every(Number.isFinite))
        throw Error('Invalid replica position')
    return [v[0], v[1], v[2]]
}

function project(source: ReplicaEntity, fields: ReturnType<typeof configure>) {
    const row: ReplicaEntity = { position: vector(source.position) }
    for (const [group, keys] of fields) {
        const values = source[group]
        if (!values) continue
        const data: Record<string, number> = {}
        for (const key of keys) {
            if (!Object.hasOwn(values, key)) continue
            if (!Number.isFinite(values[key])) throw Error('Invalid replica field')
            data[key] = values[key]
        }
        if (Object.keys(data).length) row[group] = data
    }
    return row
}

function same(a: Stats = {}, b: Stats = {}) {
    const keys = Object.keys(a)
    return keys.length === Object.keys(b).length && keys.every(k => a[k] === b[k])
}

/** One stream per match and visibility set. Publish at the room's network rate. */
export function createReplicaHost(stream: string, fields: ReplicaFields = {}) {
    const selected = configure(stream, fields)
    let tick = -1, state: ReplicaState = {}
    function snapshot(): ReplicaPacket {
        if (tick < 0) throw Error('No replica state')
        return { version: 1, stream, tick, base: null, changes: structuredClone(state) }
    }
    function publish(at: number, entities: ReplicaState): ReplicaPacket {
        if (!validTick(at) || at <= tick || !record(entities) || Object.keys(entities).length > maxEntities)
            throw Error('Invalid replica update')
        const next: ReplicaState = {}
        const packet: ReplicaPacket = { version: 1, stream, tick: at, base: tick < 0 ? null : tick, changes: {} }
        for (const key of Object.keys(state)) if (!Object.hasOwn(entities, key)) packet.changes[key] = null
        for (const [key, entity] of Object.entries(entities)) {
            if (!id(key)) throw Error('Invalid entity ID')
            const row = next[key] = project(entity, selected)
            const before = state[key]
            if (!before) packet.changes[key] = row
            else {
                const delta: Partial<ReplicaEntity> = {}
                if (row.position.some((v, i) => v !== before.position[i])) delta.position = row.position
                for (const group of selected.keys()) if (!same(row[group], before[group])) delta[group] = row[group] ?? {}
                if (Object.keys(delta).length) packet.changes[key] = delta
            }
        }
        tick = at
        state = next
        return structuredClone(packet)
    }
    return { publish, snapshot }
}

function apply(previous: ReplicaState, changes: ReplicaPacket['changes'], selected: ReturnType<typeof configure>) {
    if (!record(changes) || Object.keys(changes).length > maxEntities * 2) throw Error('Invalid changes')
    const next = { ...previous }
    for (const [key, patch] of Object.entries(changes)) {
        if (!id(key)) throw Error('Invalid entity ID')
        if (patch === null && Object.hasOwn(previous, key)) {
            delete next[key]
            continue
        }
        if (!record(patch) || !Object.keys(patch).length) throw Error('Invalid patch')
        const row = { ...previous[key] }
        for (const [field, value] of Object.entries(patch)) {
            if (field === 'position') row.position = vector(value)
            else {
                const group = field as Group, keys = selected.get(group)
                if (!keys || !record(value)) throw Error('Unexpected group')
                const data: Record<string, number> = {}
                for (const [name, n] of Object.entries(value)) {
                    if (!keys.has(name) || typeof n !== 'number' || !Number.isFinite(n)) throw Error('Unexpected field')
                    data[name] = n
                }
                if (Object.keys(data).length) row[group] = data
                else delete row[group]
            }
        }
        if (!row.position) throw Error('Missing position')
        next[key] = row
    }
    if (Object.keys(next).length > maxEntities) throw Error('Too many entities')
    return next
}

export function createReplicaClient(stream: string, fields: ReplicaFields = {}) {
    const selected = configure(stream, fields)
    let tick = -1, priorTick = -1, state: ReplicaState = {}, previous: ReplicaState = {}
    function receive(packet: unknown): 'invalid' | 'stale' | 'gap' | 'applied' {
        if (!record(packet)) return 'invalid'
        const p = packet as unknown as ReplicaPacket
        if (p.version !== 1 || p.stream !== stream || !validTick(p.tick) ||
            (p.base !== null && (!validTick(p.base) || p.base >= p.tick))) return 'invalid'
        if (p.tick <= tick) return 'stale'
        if (p.base !== null && p.base !== tick) return 'gap'
        let next: ReplicaState
        try { next = apply(p.base === null ? {} : state, p.changes, selected) }
        catch { return 'invalid' }
        priorTick = p.base ?? p.tick
        previous = p.base === null ? next : state
        state = next
        tick = p.tick
        return 'applied'
    }

    /** Interpolate between network updates. Discrete fields change on the authoritative tick. */
    function sample(at = tick): ReplicaState {
        if (!Number.isFinite(at)) throw Error('Invalid render tick')
        if (at >= tick || priorTick === tick) return structuredClone(state)
        const out = structuredClone(previous)
        const f = Math.max(0, (at - priorTick) / (tick - priorTick))
        for (const [key, row] of Object.entries(out)) {
            if (!state[key]) continue
            const a = row.position, b = state[key].position
            row.position = [a[0]*(1-f)+b[0]*f, a[1]*(1-f)+b[1]*f, a[2]*(1-f)+b[2]*f]
        }
        return out
    }
    return { get tick() { return tick }, receive, sample }
}
