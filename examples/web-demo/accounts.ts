import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Profile } from './profiles.ts'

const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const valid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
function derive(password: string, salt: Uint8Array) {
    return new Promise<Buffer>((resolve, reject) =>
        scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
            err ? reject(err) : resolve(key)
        )
    )
}

export class Accounts {
    private db: DatabaseSync
    private attempts: number[] = []
    private active = 0
    constructor(db: DatabaseSync) {
        this.db = db
        db.exec(`
        CREATE TABLE IF NOT EXISTS accounts (
            profile TEXT PRIMARY KEY REFERENCES profiles(id), salt BLOB NOT NULL, verifier BLOB NOT NULL
        ) STRICT;
        CREATE TABLE IF NOT EXISTS sessions (
            digest TEXT PRIMARY KEY, profile TEXT NOT NULL REFERENCES accounts(profile), expires INTEGER NOT NULL
        ) STRICT;
        `)
    }
    identify(token: unknown) {
        if (!valid(token)) return
        return this.db
            .prepare('SELECT profile FROM sessions WHERE digest=? AND expires>?')
            .get(digest(token), Date.now())?.profile as string | undefined
    }
    allows(id: unknown, token: unknown) {
        return (
            typeof id === 'string' &&
            (!this.db.prepare('SELECT 1 FROM accounts WHERE profile=?').get(id) ||
                this.identify(token) === id)
        )
    }
    logout(token: unknown) {
        if (valid(token)) this.db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token))
        return true
    }
    async signIn(
        register: boolean,
        input: unknown,
        password: unknown,
        create: (name: string) => Profile,
        live: () => boolean
    ) {
        const name = typeof input === 'string' ? input.normalize('NFC').trim() : ''
        if (!name || [...name].length > 24) throw Error('Anzeigename fehlt oder ist zu lang.')
        if (typeof password !== 'string' || [...password].length < 12 || password.length > 128)
            throw Error('Passwort mit 12 bis 128 Zeichen wählen.')
        const now = Date.now()
        this.attempts = this.attempts.filter((t) => now - t < 60000)
        if (this.active >= 2 || this.attempts.length >= 20)
            throw Error('Zu viele Anfragen. Bitte später erneut versuchen.')
        this.attempts.push(now)
        const user = register
            ? undefined
            : this.db
                  .prepare(
                      'SELECT id,name,salt,verifier FROM profiles JOIN accounts ON profile=id WHERE folded=?'
                  )
                  .get(name.toLowerCase())
        const salt = user ? (user.salt as Uint8Array) : randomBytes(16)
        this.active++
        let key: Buffer
        try {
            key = await derive(password, salt)
        } finally {
            this.active--
        }
        if (!live()) throw Error('Verbindung beendet')
        if (!register && (!user || !timingSafeEqual(key, user.verifier as Uint8Array)))
            throw Error('Anmeldung fehlgeschlagen.')
        const token = randomBytes(32).toString('hex')
        this.db.exec('BEGIN IMMEDIATE')
        try {
            const profile = register ? create(name) : { id: String(user!.id), name: String(user!.name) }
            if (register) this.db.prepare('INSERT INTO accounts VALUES(?,?,?)').run(profile.id, salt, key)
            this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
            this.db
                .prepare('INSERT INTO sessions VALUES(?,?,?)')
                .run(digest(token), profile.id, Date.now() + 12 * 3600000)
            this.db.exec('COMMIT')
            return { profile, token }
        } catch (error) {
            this.db.exec('ROLLBACK')
            throw error
        }
    }
}
