import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { account, call, run } from './test-account.mjs'

const owner = await account('owner')
const other = await account('other')
const root = '/api/studio/projects'
const path = root + '/' + run
const project = {
    id: run, title: 'Private', mode: 'collect', playerMode: 'singleplayer', difficulty: 'Normal',
    theme: 'Ocean', updated: Date.now(), runs: 0, best: 0,
}
const write = () => ({ requestId: randomUUID(), baseVersion: 1 })
const created = await (await call(root, owner.token, { requestId: randomUUID(), project })).json()
assert.equal(created.project.version, 1)
await call(path, '', undefined, 401)
assert.deepEqual((await (await call(root, other.token)).json()).projects, [])
for (const suffix of ['', '/versions', '/versions/1']) {
    await call(path + suffix, owner.token)
    await call(path + suffix, other.token, undefined, 404)
}
const edit = { ...project, title: 'Changed' }
await call(path, other.token, { ...write(), project: edit }, 404, 'PUT')
await call(path + '/duplicate', other.token, { ...write(), newId: randomUUID() }, 404)
await call(path + '/restore', other.token, { ...write(), version: 1 }, 404)
const remove = (token, baseVersion, status) =>
    call(path + '?requestId=' + randomUUID() + '&baseVersion=' + baseVersion, token, undefined, status, 'DELETE')
await remove(other.token, 1, 404)
assert.deepEqual(await (await call(path, owner.token)).json(), created)
await call(path, owner.token, { ...write(), project: edit }, 200, 'PUT')
await remove(owner.token, 2, 200)
await call(path, owner.token, undefined, 404)
console.log('Studio ownership OK')

const player = JSON.parse(Buffer.from(owner.token.split('.')[1], 'base64url')).sub
await call('/internal/billing', owner.token, {
    player, event: run, delta: 100, reason: 'test',
    subscription: { plan: 'Pro', expires: Math.floor(Date.now()/1000) + 3600 },
}, 401)
await call('/internal/billing/reservations', owner.token, {
    player, job: run, action: 'reserve', amount: 1, expiresAt: Date.now() + 60000,
}, 401)
const me = await (await call('/api/me', owner.token)).json()
assert.equal(me.credits, owner.me.credits)
assert.equal(me.plan, owner.me.plan)
console.log('Billing isolation OK')

const login = { email: 'owner' + run + '@example.com', password: randomUUID() }
for (let i = 0; i < 3; i++) await call('/api/auth/sign-in/email', '', login, 401)
const limited = await call('/api/auth/sign-in/email', '', login, 429)
assert.ok(Number(limited.headers.get('retry-after') ?? limited.headers.get('x-retry-after')) > 0)
await call('/api/me', owner.token)
console.log('Login throttling OK')
