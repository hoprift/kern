import test from 'node:test'
import assert from 'node:assert/strict'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'
import { Match, Replica, pack } from '../src/network.ts'
import { createKern } from '../src/sdk.ts'
import { spawnCarBody } from '../src/physics.ts'
import { characterArray } from '../src/character.ts'

const runtime = await loadNodeRuntime()
const kern = await createKern(runtime.wasm)

test('a powered vehicle transfers momentum to a character on the same floor', () => {
    const sim = kern.physics()
    try {
        const w = sim.raw
        w.add_static_box(0, -0.5, 0, 20, 0.5, 20, 0)
        const actor = w.spawn_character(0, 0, 0, 0, characterArray())
        const car = spawnCarBody(w, 0, -3, 0)
        assert.ok(w.set_velocity(car, 0, 0, 15))
        for (let i = 0; i < 12; i++) w.step()
        const player = w.entity_info(actor)
        assert.ok(player[2] > 0 && player[12] > 0)
        assert.ok(w.entity_info(car)[2] < player[2] - 1)
    } finally { sim.dispose() }
})

test('batched forces and impulses reject malformed rows and rotate an offset box', () => {
    assert.throws(() => kern.physics(0))
    const sim = kern.physics()
    try {
        const w = sim.raw, id = w.spawn(0, 0, 0, 1)
        assert.ok(!w.set_collider_obb(id, [1,1,1,0,0,0,0]))
        assert.ok(w.set_collider_obb(id, [1,1,1,0,0,0,1]))
        assert.ok(w.set_body(id, 0, 2, 0.4, 0, 0, 0))
        const row = [id, 120, 0, 0, 0, 1, 0]
        assert.equal(w.apply_loads([...row, id], false), 0)
        assert.equal(w.apply_loads([...row, id, NaN, 0, 0, 0, 0, 0], true), 1)
        assert.equal(w.apply_loads([id, 2, 0, 0, 0, 0, 0], false), 1)
        w.step()
        const info = w.entity_info(id)
        assert.equal(info[16], 3)
        assert.ok(Math.abs(info[10] - 2) < 1e-5 && info[5] < 0)
    } finally { sim.dispose() }
})

for (const scene of ['character', 'racing'] as const) for (const hz of [60, 120]) {
    test(`${scene} physics at ${hz} Hz matches two clients and recorded playback`, () => {
        const match = new Match(runtime, scene, 4, hz, true)
        const clients = [0, 2].map(seat => new Replica(runtime, scene, 4, seat, hz, true))
        const input = { x: 0, y: 1, actions: 0 }
        const words = new Uint16Array(4).fill(pack(input))
        const seq = new Uint32Array(4)
        try {
            match.game.record()
            for (const client of clients) client.receive(match.packet(0, true), 0)
            for (let t = 1; t <= hz * 6; t++) {
                match.advance(words, seq.fill(t))
                if (t % 6) continue
                for (const client of clients) {
                    client.receive(match.packet(client.confirmed.tick, true), t * 1000 / hz)
                    assert.equal(client.confirmed.hash, match.game.hash)
                    client.sample(input, t * 1000 / hz, () => {})
                }
            }
            const snap = match.game.frame(0)
            assert.equal(snap.count, 8)
            assert.ok(snap.data.every(Number.isFinite))
            assert.ok([4,5,6].some(i => Math.abs(snap.data[i * snap.stride + 2] - (scene === 'racing' ? 7 : 1)) > 0.01),
                'at least one obstacle was displaced')
            assert.deepEqual(kern.verify(match.game.save()), { tick: hz * 6, hash: match.game.hash })
        } finally {
            clients.forEach(c => c.dispose())
            match.game.dispose()
        }
    })
}
