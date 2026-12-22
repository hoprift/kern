import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { get } from 'node:http'
import { brotliDecompressSync } from 'node:zlib'
import { compress, hashed, serveFiles } from './assets.mjs'

const dir = mkdtempSync(join(tmpdir(), 'hoprift-assets-'))
mkdirSync(join(dir, 'assets'))
mkdirSync(join(dir, 'world'))
const world = Buffer.from(JSON.stringify(Array(2000).fill({ x: 1, y: 2 })))
writeFileSync(join(dir, 'world/navmesh.json'), world)
writeFileSync(join(dir, 'assets/index-DqAhSdCX.js'), 'export default 1\n'.repeat(200))
writeFileSync(join(dir, 'world/noise.bin'), randomBytes(5000))
writeFileSync(join(dir, 'world/shot.png'), world)
const total = await compress(dir)
const files = serveFiles(dir)
const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    files(req.url, req, res)
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
})
const load = (path, headers = {}) =>
    new Promise((done, fail) =>
        get({ port: server.address().port, host: '127.0.0.1', path, headers }, async (res) => {
            const parts = []
            for await (const part of res) parts.push(part)
            done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) })
        }).on('error', fail)
    )

test('only compressible files get a packed copy', () => {
    assert.equal(total.files, 2)
    assert.deepEqual(readdirSync(join(dir, 'world')).sort(), ['navmesh.json', 'navmesh.json.br', 'noise.bin', 'shot.png'])
})
test('packed and plain responses contain the same bytes and type', async () => {
    const small = await load('/world/navmesh.json', { 'accept-encoding': 'gzip, br' })
    assert.equal(small.headers['content-encoding'], 'br')
    assert.match(small.headers['content-type'], /json/)
    assert.deepEqual(brotliDecompressSync(small.body), world)
    const plain = await load('/world/navmesh.json')
    assert.equal(plain.headers['content-encoding'], undefined)
    assert.deepEqual(plain.body, world)
    assert.equal(plain.headers.vary, 'Accept-Encoding')
})
test('stable names revalidate, hashed names stay cached and nothing is public', async () => {
    const first = await load('/world/navmesh.json')
    assert.equal(first.headers['cache-control'], 'private, no-cache')
    const again = await load('/world/navmesh.json', { 'if-none-match': first.headers.etag })
    assert.equal(again.status, 304)
    assert.equal(again.headers['cache-control'], 'private, no-cache')
    const code = await load('/assets/index-DqAhSdCX.js')
    assert.equal(code.headers['cache-control'], 'private, max-age=31536000, immutable')
    const missing = await load('/assets/index-00000000.js')
    assert.equal(missing.status, 404)
    assert.equal(missing.headers['cache-control'], 'no-store')
    assert.equal(hashed('/world/index-DqAhSdCX.js'), false)
    assert.equal(hashed('/assets/logo.svg'), false)
    assert.equal(hashed('/world-0123456789abcdef/terrain/heights.bin'), true)
    assert.equal(hashed('/world/terrain/heights.bin'), false)
    assert.equal(hashed('/world-latest/terrain/heights.bin'), false)
})
