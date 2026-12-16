import { Profiles } from './profiles.ts'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import {
    Match,
    rates,
    validCommand,
    trialRules,
    type Trial,
} from '../../packages/engine-runtime/src/network.ts'
import type { EngineRuntime } from '../../packages/engine-runtime/src/engine-bridge.ts'

export const credential = (token: string) => (token ? createHash('sha256').update(token).digest('hex') : '')
export interface SavedRoom {
    listed?: boolean
    gameId?: string
    players?: (string | null)[]
    code: string
    scene: Trial
    config: ReturnType<typeof rates>
    round: number
    host: number
    keys: string[]
    match?: Match
    expires: number
}
export interface RoomStore {
    readonly profiles: Profiles
    save(room: SavedRoom): void
    restore(runtime: EngineRuntime): SavedRoom[]
    remove(code: string): void
    close(): void
}

function digest(code: string, expires: number, meta: string, data: Uint8Array) {
    return createHash('sha256')
        .update(JSON.stringify([code, expires, meta]))
        .update(data)
        .digest('hex')
}

// Persist the existing full catch-up packet, never WASM pointers or JS timers.
function reconstruct(runtime: EngineRuntime, metadata: SavedRoom, data: Uint8Array) {
    const { scene, config, keys } = metadata
    const n = keys.length
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    const ticks = view.getUint32(0, true)
    const rules = trialRules(scene, config.hz)
    if (
        n < 2 ||
        ticks > rules.countdownTicks + rules.limitTicks ||
        view.getUint32(4, true) !== 0 ||
        data.length !== 16 + 32 * n + ticks * n * 2
    )
        throw Error('Invalid snapshot length')
    const match = new Match(runtime, scene, n, config.hz)
    try {
        const inputs = new Uint16Array(n)
        const ack = Uint32Array.from(keys, (_, i) => view.getUint32(16 + i * 4, true))
        for (let tick = 0; tick < ticks; tick++) {
            for (let i = 0; i < n; i++) {
                inputs[i] = view.getUint16(16 + n * 32 + 2 * (tick * n + i), true)
                if (!validCommand(inputs[i])) throw Error('Invalid input')
            }
            match.advance(inputs, ack)
        }
        // Includes tick, Rust state hash, acknowledgements, poses and input history.
        if (!Buffer.from(match.packet(0)).equals(data)) throw Error('Replay mismatch')
        return match
    } catch (err) {
        match.game.dispose()
        throw err
    }
}

export class SQLiteRooms implements RoomStore {
    readonly profiles: Profiles
    private db: DatabaseSync
    constructor(path: string) {
        mkdirSync(dirname(path), { recursive: true })
        this.db = new DatabaseSync(path)
        this.profiles = new Profiles(this.db)
        this.db.exec(`PRAGMA journal_mode=WAL;
 PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS snapshots(
 id INTEGER PRIMARY KEY, code TEXT NOT NULL, expires INTEGER NOT NULL,
 meta TEXT NOT NULL, packet BLOB NOT NULL, checksum TEXT NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS room_history ON snapshots(code,id DESC);`)
    }
    save(room: SavedRoom) {
        const { code, expires, match, ...settings } = room
        const meta = JSON.stringify({ version: 1, ...settings, started: !!match })
        const packet = match ? new Uint8Array(match.packet(0)) : new Uint8Array(0)
        const hash = digest(code, expires, meta, packet)
        this.db.exec('BEGIN IMMEDIATE')
        try {
            // Never resurrect a revoked seat, an old roster or a previous round.
            this.db.prepare('DELETE FROM snapshots WHERE code=? AND meta<>?').run(code, meta)
            this.db
                .prepare('INSERT INTO snapshots(code,expires,meta,packet,checksum) VALUES(?,?,?,?,?)')
                .run(code, expires, meta, packet, hash)
            this.db
                .prepare(
                    'DELETE FROM snapshots WHERE code=? AND id NOT IN (SELECT id FROM snapshots WHERE code=? ORDER BY id DESC LIMIT 3)'
                )
                .run(code, code)
            if (match?.done && room.gameId && room.players)
                this.profiles.record(room.gameId, room.scene, room.round, room.players, match)
            this.db.exec('COMMIT')
        } catch (error) {
            this.db.exec('ROLLBACK')
            throw error
        }
    }
    restore(runtime: EngineRuntime) {
        const now = Date.now()
        const rooms = new Map<string, SavedRoom>()
        const rows = this.db.prepare('SELECT * FROM snapshots ORDER BY id DESC').all()
        const invalid = this.db.prepare('DELETE FROM snapshots WHERE id=?')
        const expired = new Set<string>()
        for (const row of rows) {
            const { code, meta, packet, checksum, expires } = row as unknown as {
                code: string
                meta: string
                packet: Uint8Array
                expires: number
                checksum: string
            }
            if (rooms.has(code) || expired.has(code)) continue
            try {
                if (
                    !/^[A-F0-9]{6}$/.test(code) ||
                    !Number.isSafeInteger(expires) ||
                    packet.length > 32000 ||
                    meta.length > 2048 ||
                    digest(code, expires, meta, packet) !== checksum
                )
                    throw Error('Checksum')
                if (expires <= now) {
                    expired.add(code)
                    this.remove(code)
                    continue
                }
                const m = JSON.parse(meta)
                if (
                    m.version !== 1 ||
                    !['character', 'racing'].includes(m.scene) ||
                    !Number.isSafeInteger(m.round) ||
                    m.round < 1 ||
                    typeof m.started !== 'boolean' ||
                    m.started !== !!packet.length ||
                    !Array.isArray(m.keys) ||
                    m.keys.length < 1 ||
                    m.keys.length > 4 ||
                    !m.keys.every(
                        (key: unknown) => typeof key === 'string' && (!key || /^[a-f0-9]{64}$/.test(key))
                    ) ||
                    !Number.isInteger(m.host) ||
                    m.host < 0 ||
                    m.host >= m.keys.length ||
                    !m.config?.hz ||
                    !m.config.updates
                )
                    throw Error('Metadata')
                const config = rates(m.config.hz, m.config.updates)
                const item: SavedRoom = {
                    listed: m.listed === true,
                    code,
                    expires,
                    config,
                    scene: m.scene,
                    round: m.round,
                    host: m.host,
                    keys: m.keys,
                }
                if (m.players !== undefined) {
                    if (
                        !Array.isArray(m.players) ||
                        m.players.length !== m.keys.length ||
                        m.players.some((id: unknown) => id !== null && !this.profiles.get(id)) ||
                        (m.started && typeof m.gameId !== 'string')
                    )
                        throw Error('Profile metadata')
                    item.players = m.players
                    item.gameId = m.gameId
                }
                if (m.started) {
                    item.match = reconstruct(runtime, item, packet)
                    if (item.gameId && !item.match.done && this.profiles.completed(item.gameId)) {
                        item.match.game.dispose()
                        throw Error('Round already archived')
                    }
                }
                rooms.set(code, item)
            } catch {
                console.warn('Ungültiger Kern-Sicherungsstand übersprungen', row.id)
                invalid.run(row.id)
            }
        }
        return [...rooms.values()]
    }
    remove(code: string) {
        this.db.prepare('DELETE FROM snapshots WHERE code=?').run(code)
    }
    close() {
        this.db.close()
    }
}
