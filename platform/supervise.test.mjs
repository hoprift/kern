import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { startParty, supervise } from './supervise.mjs'

const server = `const s=require('http').createServer((q,r)=>q.url==='/die'?process.exit(3):r.end(String(process.pid)))
s.listen(0,'127.0.0.1',()=>{console.log('Test party on 127.0.0.1:'+s.address().port);console.log('RESULT 7')})`
const party = (source, lines = []) => () =>
    startParty(process.execPath, ['-e', source], {
        env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH },
        ready: /^Test party on 127\.0\.0\.1:(\d+)$/,
        line: (text) => lines.push(text),
    })
async function until(check) {
    for (let i = 0; i < 200; i++) {
        if (await check()) return
        await sleep(25)
    }
    assert.fail('timeout')
}
const pid = async (game) => (await fetch(game.origin)).text()

test('restarts a crashed game without touching the others', async (t) => {
    const lines = []
    let opened = 0
    const options = { delay: 20, started: () => opened++ }
    const crashing = supervise('crashing', party(server, lines), options)
    const healthy = supervise('healthy', party(server), options)
    t.after(() => (crashing.stop(), healthy.stop()))
    await until(() => crashing.origin && healthy.origin && lines.length)
    assert.deepEqual(lines, ['RESULT 7'])
    const [before, other] = await Promise.all([pid(crashing), pid(healthy)])
    await fetch(crashing.origin + '/die').catch(() => {})
    await until(() => crashing.origin === null)
    assert.equal(await pid(healthy), other)
    await until(() => crashing.origin)
    assert.notEqual(await pid(crashing), before)
    assert.equal(await pid(healthy), other)
    assert.equal(opened, 2, 'the public port opens once per game')
})
test('backs off when a server never becomes ready', async (t) => {
    const broken = supervise('broken', party('process.exit(1)'), { delay: 10, maximum: 40 })
    const missing = supervise('missing', () => startParty('./does-not-exist', [], { ready: /x/ }), { delay: 10 })
    t.after(() => (broken.stop(), missing.stop()))
    await until(() => broken.restarts >= 3 && missing.restarts >= 2)
    assert.equal(broken.origin, null)
    assert.equal(missing.origin, null)
})
test('stop ends the server and prevents restarts', async () => {
    const game = supervise('stopped', party(server), { delay: 10 })
    await until(() => game.origin)
    game.stop()
    await until(() => game.origin === null)
    await sleep(100)
    assert.equal(game.origin, null)
    assert.equal(game.restarts, 0)
})
