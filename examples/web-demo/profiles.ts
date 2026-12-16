import { Accounts } from './accounts.ts'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Match, Trial } from '../../packages/engine-runtime/src/network.ts'

export type Profile = { id: string; name: string }
export class Profiles {
    readonly accounts: Accounts
    private db: DatabaseSync
    constructor(db: DatabaseSync) {
        this.db = db
        db.exec(`
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS profiles (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, folded TEXT NOT NULL UNIQUE
 ) STRICT;
 CREATE TABLE IF NOT EXISTS games (
 id TEXT PRIMARY KEY, scene TEXT NOT NULL, round INTEGER NOT NULL,
 ended INTEGER NOT NULL, hz INTEGER NOT NULL, tick INTEGER NOT NULL, hash TEXT NOT NULL
 ) STRICT;
 CREATE TABLE IF NOT EXISTS films(game TEXT PRIMARY KEY REFERENCES games(id),data TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS results (
 game TEXT NOT NULL REFERENCES games(id), seat INTEGER NOT NULL,
 profile TEXT REFERENCES profiles(id), rank INTEGER NOT NULL,
 phase TEXT NOT NULL, score INTEGER NOT NULL, elapsed INTEGER NOT NULL,
 PRIMARY KEY(game,seat), UNIQUE(game,profile)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS profile_games ON results(profile,game);
 `)
        this.accounts = new Accounts(db)
    }
    get(id: unknown): Profile | undefined {
        if (typeof id !== 'string') return
        return this.db.prepare('SELECT id,name FROM profiles WHERE id=?').get(id) as Profile | undefined
    }
    create(input: unknown) {
        const name = typeof input === 'string' ? input.normalize('NFC').trim() : ''
        if (!name || [...name].length > 24 || /[\p{Cc}\p{Cf}]/u.test(name))
            throw Error('Bitte 1 bis 24 sichtbare Zeichen eingeben.')
        const id = randomUUID()
        const inserted = this.db
            .prepare('INSERT INTO profiles VALUES(?,?,?) ON CONFLICT(folded) DO NOTHING')
            .run(id, name, name.toLowerCase())
        if (!inserted.changes) throw Error('Dieser Name ist bereits vergeben.')
        return { id, name }
    }
    list(token?: unknown) {
        return this.db
            .prepare(
                'SELECT id,name FROM profiles LEFT JOIN accounts ON profile=id WHERE profile IS NULL OR id=? ORDER BY folded'
            )
            .all(this.accounts.identify(token) ?? null)
    }
    completed(id: string) {
        return !!this.db.prepare('SELECT 1 FROM games WHERE id=?').get(id)
    }
    // Called inside the same transaction as the final room checkpoint.
    record(id: string, scene: Trial, round: number, players: (string | null)[], match: Match) {
        if (!match.done || players.length !== match.game.actors.length) throw Error('Incomplete round')
        const game = match.game
        const inserted = this.db
            .prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
            .run(id, scene, round, Date.now(), game.tickRate, game.tick, game.hash)
        if (!inserted.changes) return
        if (players.some(Boolean))
            this.db.prepare('INSERT INTO films VALUES(?,?)').run(
                id,
                JSON.stringify({
                    version: 1,
                    scene,
                    hz: game.tickRate,
                    names: players.map((p, i) => this.get(p)?.name ?? 'P' + (i + 1)),
                    hash: game.hash,
                    words: Array.from(match.history.subarray(0, game.tick * players.length)),
                })
            )
        const result = this.db.prepare('INSERT INTO results VALUES(?,?,?,?,?,?,?)')
        for (const [index, row] of game.standings.entries())
            result.run(id, index, players[index], row.rank, row.phase, row.score, row.elapsed)
    }
    film(id: string, game: string, remove = false) {
        if (
            typeof id !== 'string' ||
            typeof game !== 'string' ||
            !this.db.prepare('SELECT 1 FROM results WHERE profile=? AND game=?').get(id, game)
        )
            throw Error('Kein Zugriff')
        if (remove) {
            this.db.prepare('DELETE FROM films WHERE game=?').run(game)
            return true
        }
        const row = this.db.prepare('SELECT data FROM films WHERE game=?').get(game)
        if (!row) throw Error('Keine Aufnahme')
        return JSON.parse(String(row.data))
    }
    history(id: string, scene: string = '', from = 0, until = 8640000000000000, page = 0) {
        if (
            !this.get(id) ||
            !['', 'racing', 'character'].includes(scene) ||
            ![from, until, page].every(Number.isSafeInteger) ||
            from >= until ||
            page < 0 ||
            page > 1000000
        )
            throw Error('Ungültiger Profil- oder Datumsfilter.')
        const filter = ` FROM results r JOIN games g ON g.id=r.game
 WHERE r.profile=? AND (g.scene=? OR ?='') AND g.ended>=? AND g.ended<?`
        const args = [id, scene, scene, from, until]
        const summary = this.db
            .prepare(
                `SELECT scene,count(*) rounds,sum(rank=1 AND phase='won') wins,sum(score) points,sum(elapsed*1.0/hz) seconds` +
                    filter +
                    ' GROUP BY scene ORDER BY scene'
            )
            .all(...args)
        const rows = this.db
            .prepare(
                'SELECT g.id,scene,round,ended,hz,rank,phase,score,elapsed*1.0/hz seconds, EXISTS(SELECT 1 FROM films WHERE game=g.id) film' +
                    filter +
                    ' ORDER BY ended DESC,g.id DESC LIMIT 10 OFFSET ?'
            )
            .all(...args, page * 10)
        return { summary, rows }
    }
}
