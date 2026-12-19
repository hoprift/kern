import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WebSocket } from 'ws'
const keys = JSON.parse(readFileSync(resolve(process.env.HOPRIFT_STATE_DIR || '.engine/hoprift', 'local.json')))
import {account,call,origin,run} from './test-account.mjs'
const a = await account('alpha'),
    b = await account('beta')
const path = '/api/games/apex'
await call('/api/me', '', undefined, 401)
await call('/api/me', 'bad', undefined, 401)
await call(path + '/launch', '', {}, 401)
const { ticket } = await (await call(path + '/launch', a.token, {})).json()
const redeem = '/internal/games/apex/redeem'
await call(redeem, keys.RIPTIDE_KEY, { ticket }, 401)
const { player, session } = await (await call(redeem, keys.APEX_KEY, { ticket })).json()
await call(redeem, keys.APEX_KEY, { ticket }, 401)
const save = { revision: 0, state: { level: 2 } }
await call(path, a.token, save, 200, 'PUT')
await call(path, a.token, save, 409, 'PUT')
assert.equal((await (await call(path, b.token)).json()).revision, 0)
assert.equal((await (await call('/api/games/riptide', a.token)).json()).revision, 0)
assert.equal((await (await call('/api/games/castaway', a.token)).json()).revision, 0)
const launched = await (await call('/api/games/castaway/launch', a.token, {})).json()
assert.equal(launched.url, process.env.CASTAWAY_ORIGIN || 'http://127.0.0.1:5195')
await call(redeem, keys.APEX_KEY, { ticket: launched.ticket }, 401)
const progress = (game, key) =>
    fetch('http://127.0.0.1:5191/internal/games/' + game + '/progress', {
        headers: { authorization: 'Bearer ' + key, 'x-game-session': session },
    })
assert.equal((await (await progress('apex', keys.APEX_KEY)).json()).state.level, 2)
assert.equal((await progress('riptide', keys.RIPTIDE_KEY)).status, 401)
const result = { player, match_id: run, score: 23, won: true, inventory: ['Coupe'], achievements: ['Finish'] }
const match = '/internal/games/apex/result'
await call(match, a.token, result, 401)
await call(match, keys.APEX_KEY, result)
await call(match, keys.APEX_KEY, result, 409)
const data = await (await call(path, a.token)).json()
assert.deepEqual(data.stats, { played: 1, wins: 1, best: 23 })
assert.deepEqual(data.inventory, ['Coupe'])
assert.equal((await (await call(path + '/leaderboard', b.token)).json()).length > 0, true)
const entry = {
    player,
    event: run,
    delta: 10,
    reason: 'test',
    subscription: { plan: 'Pro', expires: Math.floor(Date.now() / 1000) + 3600 },
}
await call('/internal/billing', keys.BILLING_KEY, entry)
await call('/internal/billing', keys.BILLING_KEY, entry, 409)
await call('/internal/billing', keys.BILLING_KEY, { ...entry, event: run + '2', delta: -12 }, 409)
assert.equal((await (await call('/api/me', a.token)).json()).credits, 10)
await call('/api/friends', a.token, { code: b.me.code, action: 'invite' })
await call('/api/friends', a.token, { code: b.me.code, action: 'accept' }, 404)
await call('/api/friends', b.token, { code: a.me.code, action: 'accept' })
assert.equal((await (await call('/api/friends', a.token)).json())[0].accepted, true)
const partyState = async user => (await (await call('/api/party', user.token)).json())
await call('/api/party', a.token, { action: 'create' })
const party = (await partyState(a)).party.id
await call('/api/party', a.token, { party, action: 'game', value: 'castaway' })
await call('/api/party', a.token, { party, action: 'invite', value: b.me.code })
assert.ok((await partyState(b)).invites.some(invite => invite.id === party))
await call('/api/party', b.token, { party, action: 'join' })
await call('/api/party', a.token, { party, action: 'start', value: 'castaway' })
const { launch } = (await partyState(a)).party
const room = { party, launch, action: 'room', value: 'ABCDEF0123456789'.repeat(2) }
await call('/api/party', a.token, { ...room, value: 'ABCDEF' }, 400)
await call('/api/party', b.token, room, 403)
await call('/api/party', a.token, room)
assert.equal((await partyState(b)).party.room, room.value)
console.log('HTTP OK')
function queue(token) {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket('ws://127.0.0.1:5189/api/queue/apex', { origin })
        const timer = setTimeout(() => {
            socket.close()
            reject(Error('timeout'))
        }, 5000)
        socket.on('open', () => socket.send(token))
        socket.on('message', (msg) => {
            clearTimeout(timer)
            resolve(msg.toString())
        })
        socket.on('error', reject)
    })
}
const [one, two] = await Promise.all([queue(a.token), queue(b.token)])
assert.equal(one, two)
await call('/api/auth/sign-out', a.cookie, {})
await call('/api/me', a.token, undefined, 401)
assert.equal((await progress('apex', keys.APEX_KEY)).status, 401)
console.log('WS and logout OK')
