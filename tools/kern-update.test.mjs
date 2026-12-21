import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, copyFileSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { verifyRelease, patchVersion } from './kern-update.mjs'

const write = (path, data) => {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data))
}

function workspace(t) {
    const folder = mkdtempSync(join(tmpdir(), 'kern59-'))
    t.after(() => rmSync(folder, { recursive: true, force: true }))
    return folder
}

function pack(folder, version) {
    const filename = 'kern-runtime-' + version + '.tgz'
    write(join(folder, 'package/package.json'), { name: '@kern/runtime', version })
    write(join(folder, 'package/manifest.json'), { version, abi: 1, files: {} })
    execFileSync('tar', ['-czf', filename, 'package'], { cwd: folder })
    const integrity = 'sha512-' + createHash('sha512').update(readFileSync(join(folder, filename))).digest('base64')
    const entry = { version, filename, integrity }
    write(join(folder, 'latest.json'), entry)
    write(join(folder, 'verified.json'), { ...entry, ok: true, abi: 1 })
    return entry
}

test('reject ambiguous version edits', () => {
    assert.throws(() => patchVersion('x x', 'x', 'y'))
    assert.throws(() => patchVersion('z', 'x', 'y'))
    assert.equal(patchVersion('x', 'x', 'y'), 'y')
})

test('reject modified archives and incompatible ABI', t => {
    const folder = workspace(t)
    const release = pack(folder, '1.2.3')
    assert.equal(verifyRelease(folder).version, release.version)
    write(join(folder, release.filename), 'broken')
    assert.throws(() => verifyRelease(folder), /Prüfsumme/)
    write(join(folder, 'verified.json'), { ...release, abi: 2, ok: true })
    assert.throws(() => verifyRelease(folder), /ABI/)
})

// Exercise the real CLI and npm installer without touching either game checkout.
test('two consumers update together, protect later edits and roll back independently pinned versions', t => {
    const folder = workspace(t)
    const script = join(folder, 'kern/tools/kern-update.mjs')
    mkdirSync(dirname(script), { recursive: true })
    copyFileSync(join(import.meta.dirname, 'kern-update.mjs'), script)
    const sdk = join(folder, 'kern/.engine/sdk')
    const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd: folder, stdio: 'pipe', encoding: 'utf8' })
    const status = () => JSON.parse(run('status'))
    for (const [game, version] of [['racing', '0.11.0'], ['shooter', '0.12.0']]) {
        const cwd = join(folder, game)
        const old = pack(sdk, version)
        const resolved = 'file:vendor/' + old.filename
        const dependencies = { '@kern/runtime': resolved }
        const scripts = Object.fromEntries(['render:pack','render:check','build','test','test:party'].map(name => [name, 'node -v']))
        write(join(cwd, 'package.json'), { name: game, scripts, dependencies })
        write(join(cwd, 'package-lock.json'), { lockfileVersion: 3, packages: { '': { dependencies },
            'node_modules/@kern/runtime': { version, resolved, integrity: old.integrity } } })
        write(join(cwd, 'kern.js'), game==='racing' ? "runtimeLoader(KERN_VERSION,KERN_ABI,load,'" + version + "')" : "if(KERN_VERSION!=='" + version + "')throw Error()")
        mkdirSync(join(cwd,'vendor'))
        copyFileSync(join(sdk, old.filename), join(cwd,'vendor',old.filename))
        write(join(cwd,'.gitignore'), '*')
        execFileSync('git', ['init','--quiet'], { cwd })
    }
    const server = join(folder, 'shooter/backend')
    write(join(server,'Cargo.toml'), '[package]\nname = "fixture"\nversion = "1.0.0"\n[dependencies]\nengine-core = {path="vendor/engine-core"}\n')
    write(join(server,'src/lib.rs'), '')
    write(join(server,'vendor/engine-core/Cargo.toml'), '[package]\nname = "engine-core"\r\nversion = "0.11.0"\n')
    write(join(server,'vendor/engine-core/src/lib.rs'), '')
    write(join(folder,'shooter/tools/sync-kern.mjs'), '')
    execFileSync('cargo', ['generate-lockfile','--offline'], { cwd: server, stdio: 'pipe' })
    pack(sdk, '0.12.1')
    const start = status()
    assert.throws(() => run('update', 'stale'), /Veraltete Freigabe/)
    const sync = join(folder, 'shooter/tools/sync-kern.mjs')
    write(sync, 'throw Error("simulation_failed")')
    assert.throws(() => run('update', start.revision), /simulation_failed/)
    assert.deepEqual(status().pins, start.pins)
    write(sync, '')
    run('update', start.revision)
    assert.deepEqual(Object.values(status().pins).map(x => x.version), ['0.12.1','0.12.1'])
    const stamp = join(server,'vendor/kern.json')
    write(stamp, 'later edits')
    assert.throws(() => run('rollback'), /Dateien seit Update geändert/)
    rmSync(stamp)
    run('rollback')
    assert.deepEqual(status().pins, start.pins)
    assert.equal(existsSync(join(folder,'kern/.engine/previous-kern.json')), false)
})
