import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const state = resolve(process.env.HOPRIFT_STATE_DIR || '.engine/hoprift')
if (process.env.HOPRIFT_STATE_DIR && process.env.DATABASE_URL)
    throw Error('Use either HOPRIFT_STATE_DIR or DATABASE_URL, not both')
const pgPort = Number(process.env.HOPRIFT_PG_PORT || 55439)
if (!Number.isInteger(pgPort) || pgPort < 1 || pgPort > 65535) throw Error('Invalid HOPRIFT_PG_PORT')
mkdirSync(state, { recursive: true })
const file = resolve(state, 'local.json')
const secret = () => randomBytes(32).toString('hex')
if (!existsSync(file))
    writeFileSync(
        file,
        JSON.stringify({
            password: secret(),
            BETTER_AUTH_SECRET: secret(),
            APEX_KEY: secret(),
            RIPTIDE_KEY: secret(),
            CASTAWAY_KEY: secret(),
            TOYPANIC_KEY: secret(),
            BILLING_KEY: secret(),
        }),
        { mode: 0o600, flag: 'wx' }
    )
const { password, ...keys } = JSON.parse(readFileSync(file))
const env = {
    HOPRIFT_ORIGIN: 'http://127.0.0.1:5189',
    APEX_ORIGIN: 'http://127.0.0.1:5192',
    RIPTIDE_ORIGIN: 'http://127.0.0.1:5193',
    CASTAWAY_ORIGIN: 'http://127.0.0.1:5195',
    TOYPANIC_ORIGIN: 'http://127.0.0.1:5196',
    // Existing local.json files stay untouched. API and gateway share this process-local fallback.
    CASTAWAY_KEY: secret(),
    TOYPANIC_KEY: secret(),
    ...keys,
    ...process.env,
}
if (!env.DATABASE_URL) {
    const bin =
        process.env.PG_BIN || resolve('platform/node_modules/@embedded-postgres/windows-x64/native/bin')
    const data = resolve(state, 'postgres')
    const pg = (cmd, args, options = {}) =>
        execFileSync(resolve(bin, cmd + (process.platform === 'win32' ? '.exe' : '')), args, options)
    if (!existsSync(resolve(data, 'PG_VERSION'))) {
        const pw = resolve(state, secret())
        writeFileSync(pw, password + '\n', { mode: 0o600, flag: 'wx' })
        try {
            pg('initdb', [
                '-D',
                data,
                '-U',
                'hoprift',
                '--encoding=UTF8',
                '--locale=C',
                '--auth=scram-sha-256',
                '--pwfile=' + pw,
            ])
        } finally {
            unlinkSync(pw)
        }
    }
    const opts = ['-D', data]
    let running = false
    if (existsSync(resolve(data, 'postmaster.pid'))) {
        try {
            pg('pg_ctl', [...opts, 'status'], { stdio: 'ignore' })
            running = true
        } catch (error) {
            if (error.status !== 3) throw error
        }
    }
    if (!running) {
        pg(
            'pg_ctl',
            [...opts, '-l', resolve(state, 'postgres.log'), '-o', '-h 127.0.0.1 -p ' + pgPort, '-w', 'start'],
            { stdio: 'ignore' }
        )
    }
    env.DATABASE_URL = 'postgres://hoprift:' + password + '@127.0.0.1:' + pgPort + '/postgres'
}
const mode = process.argv[2]
const toyOnly = mode === 'toypanic'
if (mode === 'db') process.exit()
const children = []
function start(program, args, variables) {
    const stdio = args[0] === 'platform/games.mjs' ? ['inherit', 'inherit', 'inherit', 'ipc'] : 'inherit'
    const child = spawn(program, args, { env: variables, stdio })
    children.push(child)
    child.once('exit', (code) => stop(code ?? 1))
}
let stopping = false
function stop(code) {
    if (stopping) return
    stopping = true
    children.forEach((p) => (p.connected ? p.disconnect() : p.kill()))
    process.exitCode = code
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
if (mode !== 'api') start(process.execPath, ['platform/auth.ts'], env)
if (mode !== 'auth') {
    for (let i = 0; i < 100; i++) {
        try {
            if ((await fetch('http://127.0.0.1:5190/api/auth/providers')).ok) break
        } catch {}
        if (stopping) process.exit(1)
        if (i === 99) {
            stop(1)
            throw Error('Better Auth unavailable')
        }
        await new Promise((resolve) => setTimeout(resolve, 150))
    }
    try {
        if (!mode) {
            execFileSync('cargo', ['build', '--locked', '--manifest-path', '../racing/backend/Cargo.toml'], { stdio: 'inherit' })
        }
        execFileSync('cargo', ['build', '--locked', '--manifest-path', 'platform/api/Cargo.toml'], {
            stdio: 'inherit',
        })
    } catch (error) {
        stop(1)
        throw error
    }
    start(
        resolve('platform/api/target/debug/hoprift-api' + (process.platform === 'win32' ? '.exe' : '')),
        [],
        env
    )
    if (!mode || toyOnly)
        start(process.execPath, ['platform/games.mjs', ...(toyOnly ? ['toypanic'] : [])], {
            PATH: env.PATH ?? env.Path,
            SystemRoot: env.SystemRoot,
            HOPRIFT_ORIGIN: env.HOPRIFT_ORIGIN,
            APEX_ORIGIN: env.APEX_ORIGIN,
            RIPTIDE_ORIGIN: env.RIPTIDE_ORIGIN,
            APEX_KEY: env.APEX_KEY,
            RIPTIDE_KEY: env.RIPTIDE_KEY,
            CASTAWAY_KEY: env.CASTAWAY_KEY,
            CASTAWAY_ORIGIN: env.CASTAWAY_ORIGIN,
            TOYPANIC_KEY: env.TOYPANIC_KEY,
            TOYPANIC_ORIGIN: env.TOYPANIC_ORIGIN,
            HOPRIFT_STATE_DIR: state,
        })
    if (!mode || toyOnly)
        start(
            process.execPath,
            ['../hoprift/node_modules/vite/bin/vite.js', '../hoprift'],
            process.env
        )
}
