import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, unlinkSync, renameSync, mkdirSync, lstatSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const root = resolve(import.meta.dirname, '..')
const cache = join(root, '.engine')
const games = ['racing', 'shooter']
const dir = game => join(root, '..', game)
const read = file => readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))
const encode = data => JSON.stringify(data, null, 2) + '\n'
const hash = data => createHash('sha256').update(data).digest('hex')
const integrity = data => 'sha512-' + createHash('sha512').update(data).digest('base64')
const archive = version => {
    assert.match(version, /^\d+\.\d+\.\d+$/)
    return 'vendor/kern-runtime-' + version + '.tgz'
}
const sdk = '@kern/runtime'
const installed = 'node_modules/' + sdk
const backup = join(cache, 'previous-kern.json')

function npm(cwd, ...args) {
    // All command arguments are fixed by this module, including on Windows.
    const options = { cwd, stdio: 'inherit' }
    if (process.env.npm_execpath)
        execFileSync(process.execPath, [process.env.npm_execpath, ...args], options)
    else if (process.platform === 'win32')
        execFileSync('cmd.exe', ['/d', '/c', 'npm', ...args], options)
    else execFileSync('npm', args, options)
}

export function verifyRelease(folder) {
    const { version, filename, ok, abi, integrity: expected } = json(join(folder, 'verified.json'))
    assert.equal(ok, true)
    assert.equal(abi, 1, 'Unbekannte Kern-ABI')
    assert.equal('vendor/' + filename, archive(version))
    assert.deepEqual(json(join(folder, 'latest.json')), { version, filename, integrity: expected })
    const bytes = readFileSync(join(folder, filename))
    assert.equal(integrity(bytes), expected, 'SDK-Prüfsumme falsch')
    return { version, bytes, integrity: expected }
}

function pin(game) {
    const cwd = dir(game)
    const pkg = json(join(cwd, 'package.json'))
    const lock = json(join(cwd, 'package-lock.json'))
    const entry = lock.packages[installed]
    const path = archive(entry.version)
    assert.equal(pkg.dependencies[sdk], 'file:' + path)
    assert.equal(lock.packages[''].dependencies[sdk], entry.resolved)
    assert.equal(entry.resolved, pkg.dependencies[sdk])
    assert.equal(integrity(readFileSync(join(cwd, path))), entry.integrity)
    const loader = read(join(cwd, 'kern.js'))
    assert.ok(loader.includes("KERN_VERSION!=='" + entry.version + "'") ||
        loader.includes("runtimeLoader(KERN_VERSION,KERN_ABI,") && loader.includes(",'" + entry.version + "')"))
    return { version: entry.version, integrity: entry.integrity }
}

export function status() {
    const pins = Object.fromEntries(games.map(game => [game, pin(game)]))
    const release = existsSync(join(cache, 'sdk/verified.json')) ? verifyRelease(join(cache, 'sdk')) : null
    const target = release && { version: release.version, integrity: release.integrity }
    const previous = existsSync(backup) ? json(backup).previous : null
    return { ok: true, pins, target, previous, revision: hash(JSON.stringify({ pins, target, previous })) }
}

function locations(game, from, to) {
    return [...new Set(['package.json', 'package-lock.json', 'kern.js', archive(from), archive(to),
        ...game === 'racing' ? ['backend/build.json', 'backend/racing.tar.gz',
            'backend/vendor/engine-core/Cargo.toml','backend/Cargo.lock',
            ...['vehicle','race','traffic','offline/action','offline/course','offline/mod','offline/opponents','offline/party','offline/score','offline/tests'].map(n=>'backend/vendor/engine-core/src/'+n+'.rs')] : [
            'backend/vendor/kern.json', 'backend/vendor/engine-core/Cargo.toml', 'backend/Cargo.lock',
            'backend/vendor/engine-core/src/shooter_motion.rs', 'backend/vendor/engine-core/src/shooter_weapon.rs',
        ]])]
}

// Restrict both backup and restore to known files. Never reset a Git worktree.
function snapshot(previous, target) {
    const files = {}
    for (const game of games) {
        for (const name of locations(game, previous[game].version, target.version)) {
            const file = join(dir(game), name)
            if (existsSync(file)) assert.ok(lstatSync(file).isFile(), file)
            files[game + '/' + name] = existsSync(file) ? readFileSync(file, 'base64') : null
        }
    }
    return { previous, target, files }
}

function install(game) {
    npm(dir(game), 'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', '--no-save')
}

function restore(state) {
    for (const game of games) {
        for (const name of locations(game, state.previous[game].version, state.target.version)) {
            const file = join(dir(game), name)
            const data = state.files[game + '/' + name]
            if (data !== null) writeFileSync(file, Buffer.from(data, 'base64'))
            else if (existsSync(file)) unlinkSync(file)
        }
    }
    for (const game of games) install(game)
}

export function patchVersion(source, before, after) {
    assert.equal(source.split(before).length, 2, 'Versionsmarke fehlt oder ist mehrdeutig: ' + before)
    return source.replace(before, after)
}

function apply(game, release) {
    const cwd = dir(game)
    const old = pin(game)
    if (old.version === release.version) {
        assert.equal(old.integrity, release.integrity, 'Geändertes SDK braucht eine neue Version')
        if (!existsSync(join(cwd, installed, 'manifest.json'))) install(game)
        return
    }
    assert.ok(release.version.localeCompare(old.version, 'en', { numeric: true }) > 0, 'Für Rückkehr kern:rollback verwenden')
    const file = archive(release.version)
    const spec = 'file:' + file
    const pkg = json(join(cwd, 'package.json'))
    const lock = json(join(cwd, 'package-lock.json'))
    pkg.dependencies[sdk] = lock.packages[''].dependencies[sdk] = spec
    Object.assign(lock.packages[installed], { version: release.version, resolved: spec, integrity: release.integrity })
    writeFileSync(join(cwd, file), release.bytes, { flag: 'wx' })
    writeFileSync(join(cwd, 'package.json'), encode(pkg))
    writeFileSync(join(cwd, 'package-lock.json'), encode(lock))
    const patch = (name, prefix) => {
        const path = join(cwd, name)
        writeFileSync(path, patchVersion(read(path), prefix + old.version, prefix + release.version))
    }
    patch('kern.js', read(join(cwd, 'kern.js')).includes("KERN_VERSION!=='") ? "KERN_VERSION!=='" : ",'")
    install(game)
    if (game === 'shooter' || pkg.scripts?.['kern:check']) {
        const native = ['backend/vendor/engine-core/Cargo.toml', 'backend/Cargo.lock'].map(name=>{
            const source=read(join(cwd,name))
            const match=source.match(/(name = "engine-core"\r?\nversion = ")(\d+\.\d+\.\d+)"/)
            assert.ok(match, name)
            return {name,source,prefix:match[1],version:match[2]}
        })
        assert.equal(native[0].version,native[1].version,'Native Pins widersprechen sich')
        for(const {name,source,prefix,version} of native)
            writeFileSync(join(cwd,name),patchVersion(source,prefix+version,prefix+release.version))
        execFileSync(process.execPath, ['tools/sync-kern.mjs', '--sync', '--sdk-only'], { cwd, stdio: 'inherit' })
    }
    if(game==='racing' && pkg.scripts?.['render:pack']) npm(cwd, 'run', 'render:pack')
    unlinkSync(join(cwd, archive(old.version)))
}

function check(game) {
    const cwd = dir(game)
    const { version } = pin(game)
    const manifest = json(join(cwd, installed, 'manifest.json'))
    assert.equal(manifest.abi, 1)
    assert.equal(manifest.version, version)
    for (const [name, expected] of Object.entries(manifest.files)) {
        assert.match(name, /^(?:[\w-]+\/)*[\w.-]+$/)
        assert.equal(hash(readFileSync(join(cwd, installed, name))), expected, name)
    }
    // Racing's socket tests compare the served bundle with the installed WASM.
    npm(cwd, 'run', 'build')
    npm(cwd, 'test')
    if (game === 'racing') {
        if(json(join(cwd,'package.json')).scripts?.['render:check']) npm(cwd, 'run', 'render:check')
        npm(cwd, 'run', 'test:party')
    } else {
        execFileSync('cargo', ['test', '--locked', '--manifest-path', 'backend/Cargo.toml'], { cwd, stdio: 'inherit' })
    }
}

function run(action, expected) {
    if (action === 'status') return console.log(JSON.stringify(status()))
    if (action === 'check') return games.forEach(check)
    assert.ok(['update','rollback'].includes(action))
    mkdirSync(cache, { recursive: true })
    const mutex = join(cache, 'kern-update.lock')
    writeFileSync(mutex, String(process.pid), { flag: 'wx' })
    try {
        for (const game of games) {
            const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: dir(game), encoding: 'utf8' })
            assert.equal(dirty, '', game + ' hat lokale Änderungen')
        }
        if (action === 'update' && !expected) npm(root, 'run', 'kern:release')
        const rollback = action === 'rollback'
        if (rollback) assert.ok(existsSync(backup), 'Keine vorherige lokale Kern-Version gesichert')
        const saved = rollback ? json(backup) : null
        if (expected) assert.equal(status().revision, expected, 'Veraltete Freigabe')
        const pins = Object.fromEntries(games.map(game => [game, pin(game)]))
        const release = rollback ? null : verifyRelease(join(cache, 'sdk'))
        const target = saved?.target ?? { version: release.version, integrity: release.integrity }
        const before = snapshot(saved?.previous ?? pins, target)
        if (rollback) assert.equal(hash(JSON.stringify(before.files)), saved.after, 'Dateien seit Update geändert')
        try {
            if (rollback) restore(saved)
            else for (const game of games) apply(game, release)
            for (const game of games) {
                assert.deepEqual(pin(game), rollback ? saved.previous[game] : target)
                check(game)
            }
            const after = hash(JSON.stringify(snapshot(before.previous, target).files))
            if (rollback) unlinkSync(backup)
            else if (after !== hash(JSON.stringify(before.files))) {
                writeFileSync(backup + '.tmp', JSON.stringify({ ...before, after }))
                renameSync(backup + '.tmp', backup)
            }
        } catch (error) {
            try {
                restore(before)
            } catch (recovery) {
                throw new AggregateError([error, recovery], 'Update und Wiederherstellung fehlgeschlagen')
            }
            throw error
        }
        console.log('Beide Spiele geprüft. Änderungen vor dem Commit kontrollieren.')
    } finally { unlinkSync(mutex) }
}

if (import.meta.main) run(process.argv[2], process.argv[3])
