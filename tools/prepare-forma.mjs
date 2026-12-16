import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, cpSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url)),
    forma = resolve(root, '../agent-threejs-os'),
    web = join(root, 'examples/web-demo')
const staging = join(root, '.engine')
mkdirSync(staging, { recursive: true })
const dir = mkdtempSync(join(staging, 'forma-'))
console.log(dir)
function call(op, args) {
    return JSON.parse(
        execFileSync(process.execPath, ['--import', 'tsx', 'cli.ts', op, JSON.stringify(args)], {
            cwd: forma,
            env: { ...process.env, TSX_DISABLE_CACHE: '1' },
            encoding: 'utf8',
            maxBuffer: 8000000,
        })
    )
}
function files(path) {
    return Object.fromEntries(
        readdirSync(path, { recursive: true, withFileTypes: true })
            .filter((x) => x.isFile())
            .map((x) => {
                const file = join(x.parentPath, x.name)
                return [
                    file.slice(path.length + 1).replaceAll('\\', '/'),
                    createHash('sha256').update(readFileSync(file)).digest('hex'),
                ]
            })
    )
}
const config = join(web, 'forma.config.json'),
    data = JSON.parse(readFileSync(config))
for (const [name, id, revision, count, total] of [
    ['momiji', 'sh-momiji', 4, 135, 135],
    ['frostwerk', 'sh-frostwerk', 5, 104, 104],
    ['valley', 'mediterranean-valley', 1, 1915, 1916],
]) {
    const map = 'kern-' + name,
        pack = 'worlds/' + map + '-r' + revision
    const validation = call('world_validate', { id, revision })
    if (validation.ok === false) throw Error(JSON.stringify(validation).slice(0, 800))
    const [a, b] = ['a', 'b'].map((s) => {
        const out = join(dir, map + s)
        const result = call('world_export', {
            id,
            revision,
            kern: true,
            reproducible: true,
            runtime: true,
            out,
        })
        const check = call('world_verify_export', { dir: out })
        writeFileSync(out + '.json', JSON.stringify({ result, check, validation }))
        console.log(
            map,
            s,
            check.ok,
            JSON.stringify([result.notes, check.warnings, check.errors]).slice(0, 320)
        )
        assert.ok(check.ok)
        return out
    })
    const hashes = files(a)
    assert.deepEqual(hashes, files(b))
    const m = JSON.parse(readFileSync(join(a, 'manifest.json')))
    assert.deepEqual(
        [m.kern.version, m.world.id, m.world.revision, m.colliders.count, m.colliders.total],
        [1, id, revision, count, total]
    )
    const pin = {
        id: map,
        world: { id, revision },
        pack,
        manifestHash: hashes['manifest.json'],
        sourceHash: m.source.worldHash,
        assets: Object.fromEntries(
            m.dependencies.assets.filter((x) => x.revision).map((x) => [x.id, x.revision])
        ),
    }
    const previous = data.maps.find((x) => x.id === map)
    assert.deepEqual(pin, previous)
    console.log(
        map,
        Object.keys(hashes).length,
        pin.manifestHash,
        pin.sourceHash,
        Object.keys(pin.assets).length
    )
    const target = join(web, pack)
    if (existsSync(target)) assert.deepEqual(hashes, files(target))
    else cpSync(a, target, { recursive: true, errorOnExist: true, force: false })
}
execFileSync(process.execPath, ['--import', 'tsx', join(root, 'tools/forma-fixture.mjs')], {
    cwd: forma,
    env: { ...process.env, TSX_DISABLE_CACHE: '1' },
    stdio: 'inherit',
})
