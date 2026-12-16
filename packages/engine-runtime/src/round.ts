import type { WasmEngine } from './engine-bridge.ts'
import type { FormaMarker } from './forma/package.ts'

type Vec3 = [number, number, number]
export interface Spawn {
    feet: Vec3
    yaw?: number
}
export interface Box {
    center: Vec3
    half: Vec3
    yaw?: number
}
export interface Goal extends Box {
    points: number
}
export interface RoundRules {
    countdownTicks: number
    limitTicks: number
    targetPoints?: number
    ordered?: boolean
    spawns: Spawn[]
    goals: Goal[]
    forbidden?: Box[]
}
export const RESTART = 128
export const RESPAWN = 64
const phases = ['countdown', 'running', 'won', 'timeout', 'blocked'] as const
export interface RoundState {
    phase: (typeof phases)[number]
    countdown: number
    elapsed: number
    score: number
    goals: number
    spawn: number
    maskLow: number
    maskHigh: number
}

export function readRound(raw: WasmEngine, data = new Uint32Array(8)): RoundState | undefined {
    if (!raw.round_state(data)) return
    return decodeRound(data)
}
function decodeRound(data: Uint32Array): RoundState {
    const [phase, countdown, elapsed, score, goals, spawn, maskLow, maskHigh] = data
    return { phase: phases[phase], countdown, elapsed, score, goals, spawn, maskLow, maskHigh }
}
export type Role = 'human' | 'bot'
export interface Standing extends RoundState {
    actor: number
    role: Role
    rank: number
}
export function addPlayers(raw: WasmEngine, roles: readonly Role[]) {
    if (
        !Array.isArray(roles) ||
        roles.length < 2 ||
        roles.length > 4 ||
        roles[0] !== 'human' ||
        roles.some((r) => r !== 'human' && r !== 'bot') ||
        !raw.configure_players(Uint8Array.from(roles, (r) => Number(r === 'bot')))
    )
        throw Error('Invalid participants or insufficient free spawns')
}
export function standings(raw: WasmEngine, packet: Uint32Array): Standing[] {
    if (!raw.standings(packet)) throw Error('Missing roster')
    const result: Standing[] = []
    for (let i = 0; i < packet.length; i += 11) {
        result.push({
            actor: packet[i],
            role: packet[i + 1] ? 'bot' : 'human',
            rank: packet[i + 2],
            ...decodeRound(packet.subarray(i + 3, i + 11)),
        })
    }
    return result
}
function valid(v: Vec3) {
    return Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
}
function integer(n: number) {
    return Number.isInteger(n) && n >= 0 && n <= 0xffffffff
}
function pose(v: Vec3, yaw = 0) {
    if (!valid(v) || !Number.isFinite(yaw)) throw Error('Invalid pose')
    return [...v, yaw]
}
function bounds(b: Box) {
    if (!valid(b.half) || Math.min(...b.half) <= 0) throw Error('Invalid zone size')
    const [x, y, z, yaw] = pose(b.center, b.yaw)
    return [x, y, z, ...b.half, yaw]
}
function packets(r: RoundRules) {
    const { countdownTicks, limitTicks, targetPoints = 0, ordered = true, spawns, goals, forbidden = [] } = r
    if (
        ![spawns, goals, forbidden].every(Array.isArray) ||
        !goals.length ||
        goals.length + forbidden.length > 64 ||
        !spawns.length ||
        spawns.length > 64 ||
        typeof ordered !== 'boolean' ||
        ![countdownTicks, limitTicks, targetPoints].every(integer) ||
        !limitTicks ||
        limitTicks > 86400000 ||
        countdownTicks > 3600000 ||
        goals.some((g) => !integer(g.points) || !g.points)
    )
        throw Error('Invalid round rules')
    const total = goals.reduce((n, g) => n + g.points, 0)
    if (!integer(total) || targetPoints > total) throw Error('Unreachable target or score overflow')
    return [
        Uint32Array.of(countdownTicks, limitTicks, targetPoints, Number(ordered)),
        Float32Array.from(spawns.flatMap((s) => pose(s.feet, s.yaw))),
        Float32Array.from([...goals, ...forbidden].flatMap(bounds)),
        Uint32Array.from([...goals.map((g) => g.points), ...forbidden.map(() => 0)]),
    ] as const
}
export function installRound(raw: WasmEngine, actor: number, rules: RoundRules) {
    if (!raw.configure_round(actor, ...packets(rules))) throw Error('Invalid round or no free spawn')
}

// Bindings belong to Kern. Forma defines the marker records, not the game rules.
export interface MarkerBinding {
    id: string
    role: 'spawn' | 'goal' | 'forbidden'
    size?: Vec3
    points?: number
}
export function roundFromMarkers(
    markers: FormaMarker[],
    bindings: MarkerBinding[],
    timing: Pick<RoundRules, 'countdownTicks' | 'limitTicks' | 'ordered' | 'targetPoints'>
): RoundRules {
    const byId = new Map<string, FormaMarker>()
    for (const m of markers) {
        if (!m.id || byId.has(m.id)) throw Error('Missing or duplicate marker id ' + m.id)
        pose(m.position, m.yaw)
        if (m.size && (!valid(m.size) || Math.min(...m.size) <= 0)) throw Error('Invalid marker size ' + m.id)
        byId.set(m.id, m)
    }
    const used = new Set<string>()
    const spawns: Spawn[] = [],
        goals: Goal[] = [],
        forbidden: Box[] = []
    for (const binding of bindings) {
        const { id, role } = binding
        const m = byId.get(id)
        if (!m || used.has(id)) throw Error('Unknown or duplicate binding ' + id)
        used.add(id)
        if (role === 'spawn') {
            spawns.push({ feet: [...m.position], yaw: m.yaw })
            continue
        }
        const size =
            binding.size ?? m.size ?? (m.kind === 'goal' || m.kind === 'trigger' ? [2, 2, 2] : undefined)
        if (!size || !valid(size)) throw Error('Missing zone size ' + id)
        const box: Box = {
            center: [
                m.position[0],
                m.position[1] + (['checkpoint', 'goal', 'trigger'].includes(m.kind) ? size[1] / 2 : 0),
                m.position[2],
            ],
            half: [size[0] / 2, size[1] / 2, size[2] / 2],
            yaw: m.yaw,
        }
        if (role === 'goal') goals.push({ ...box, points: binding.points ?? 1 })
        else if (role === 'forbidden') forbidden.push(box)
        else throw Error('Unknown marker role')
    }
    for (const m of markers)
        if (m.kind === 'spawn' && !used.has(m.id)) spawns.push({ feet: [...m.position], yaw: m.yaw })
    const result = { ...timing, spawns, goals, forbidden }
    packets(result)
    return result
}
