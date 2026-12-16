import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { AssetCache, inspectFormaPackage } from '../src/forma/loader.ts'
import { pins } from '../src/forma/profile.ts'
import { validateWorldPackage } from '../src/forma/package.ts'
import { fsFetch } from './fs-fetch.ts'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const web = resolve(root, 'examples/web-demo')
const maps = JSON.parse(readFileSync(resolve(web, 'forma.config.json'), 'utf8')).maps.slice(2)
const fixture = JSON.parse(readFileSync(resolve(root, '.engine/fixture.json'), 'utf8'))
for (const map of maps)
    test('validated original bytes ' + map.id, async () => {
        const p = await inspectFormaPackage(map.pack, new AssetCache(fsFetch(web)), pins(map))
        assert.equal(p.validation.ok, true)
        assert.equal(p.profile!.colliders.length, p.manifest.colliders!.total)
    })
test('regular v2 counts terrain', () => {
    const manifest = {
        format: 'forma.world.pack',
        version: 2,
        world: { id: 'x', revision: 1 },
        colliders: { file: 'colliders.json', count: 1 },
    }
    const data = { manifest, markers: [], colliders: [{ id: 'floor', shape: 'heightfield' }] }
    assert.equal(validateWorldPackage(data).ok, true)
    manifest.colliders.count = 0
    assert.equal(validateWorldPackage(data).ok, false)
})
async function inspect(file = '', edit?: (v: any) => void, damage?: (v: Uint8Array) => Uint8Array) {
    const read = (name: string) => new Uint8Array(readFileSync(resolve(fixture, name)))
    const json = (name: string) => JSON.parse(new TextDecoder().decode(read(name)))
    const m = json('manifest.json')
    let changed
    if (file === 'manifest.json') edit!(m)
    else if (file) {
        const value = damage ? null : json(file)
        edit?.(value)
        changed = damage ? damage(read(file)) : new TextEncoder().encode(JSON.stringify(value))
        m.hashes[file] = createHash('sha256').update(changed).digest('hex')
    }
    const replacements = new Map([
        ['manifest.json', new Response(JSON.stringify(m))],
        [file, new Response(changed as BodyInit)],
    ])
    if (file === 'manifest.json') replacements.set(file, new Response(JSON.stringify(m)))
    return inspectFormaPackage(
        '/',
        new AssetCache(
            async (req) => replacements.get(String(req).slice(1))?.clone() ?? fsFetch(fixture)(req)
        )
    )
}
test('isolated export and rehashed corrupt data', async () => {
    assert.ok((await inspect()).profile?.terrain?.holes?.includes(1))
    for (const [file, code, edit] of [
        ['manifest.json', 'PROFILE_VERSION', (m: any) => m.kern.version++],
        ['manifest.json', 'PACK_PATH', (m: any) => m.files.push('../x')],
        ['manifest.json', 'TERRAIN_PATCH', (m: any) => (m.terrain.patch = true)],
        ['surfaces.json', 'SURFACE_VERSION', (m: any) => m.version++],
        ['surfaces.json', 'PALETTE_INVALID', (m: any) => (m.terrain.palette[0] = '?')],
        ['colliders.json', 'ID_DUPLICATE', (m: any) => m.colliders.push(m.colliders[0])],
        [
            'colliders.json',
            'COLLIDER_INVALID',
            (m: any) => (m.colliders.find((c: any) => c.id === 'cap').s[1] = 0),
        ],
        ['markers.json', 'ID_DUPLICATE', (m: any) => m.markers.push(m.markers[0])],
        ['nav.json', 'NAV_REFERENCE', (m: any) => m.obstacles.push('unknown')],
    ] as const)
        await assert.rejects(inspect(file, edit), { code })
    await assert.rejects(
        inspect('terrain/heights.bin', undefined, (a) => a.slice(1)),
        { code: 'SIZE_MISMATCH' }
    )
    await assert.rejects(
        inspect('terrain/heights.bin', undefined, (a) => a.fill(255, 0, 4)),
        { code: 'HEIGHT_INVALID' }
    )
    await assert.rejects(
        inspect('terrain/materials.bin', undefined, (a) => a.fill(255, 0, 1)),
        { code: 'PALETTE_INDEX' }
    )
})
test('replay resolves alternate spawn independently of the legacy pack',async()=>{
 const {loadForma}=await import('../src/sdk.ts')
 const {formaTrackFor}=await import('../../../tools/engine-ops.ts')
 const map=maps[0]
 const data=await loadForma(map.pack,map,{fetch:fsFetch(web),spawnId:'spawn-b'})
 assert.deepEqual((await formaTrackFor(data.revision))?.spawn,data.layout.spawn)
 assert.equal((await formaTrackFor('sh-momiji@4'))?.profile,undefined)
 assert.notDeepEqual((await formaTrackFor('sh-momiji@4'))?.spawn,data.layout.spawn)
})
test('pins, missing and damaged files', async () => {
    const get = (opts = {}, pin = {}) =>
        inspectFormaPackage(maps[0].pack, new AssetCache(fsFetch(web, opts)), pin)
    await assert.rejects(get({ corrupt: ['world.glb'] }), { code: 'HASH_MISMATCH' })
    await assert.rejects(get({}, { manifestHash: 'x' }), { code: 'MANIFEST_HASH' })
    await assert.rejects(get({}, { revision: 123 }), { code: 'PIN_MISMATCH' })
    assert.equal((await get({ missing: ['nav.json'] })).validation.ok, false)
})
