import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, Replica, neutral } from '../src/network.ts'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'

const rt = await loadNodeRuntime()
for (const compact of [false,true]) for (const hz of [60,120]) {
    test(`rejected suffix leaves confirmed state intact and allows retry at ${hz} Hz, compact=${compact}`,()=>{
        const m=new Match(rt,'character',4,hz,true)
        const r=new Replica(rt,'character',4,1,hz,true)
        try {
            r.receive(m.packet(0,compact),0)
            const hash=r.confirmed.hash
            const input={x:1,y:0,actions:0}
            const before=r.sample(input,10000,()=>{})
            assert.equal(r.predicted.tick,hz/2)
            assert.throws(()=>r.spectate(NaN))
            assert.throws(()=>r.sample(input,Infinity,()=>{}))
            const words=new Uint16Array(4).fill(neutral), seq=new Uint32Array(4)
            assert.throws(()=>m.advance(Uint16Array.of(0xffff,0,0,0),seq))
            assert.throws(()=>m.advance(words,new Uint32Array(3)))
            assert.equal(m.game.tick,0)
            for(let i=0;i<30;i++) m.advance(words,seq)
            const packet=m.packet(0,compact)
            for(const offset of [8,packet.byteLength-1,...(compact?[]:[32])]) {
                const bad=packet.slice(0)
                const bytes=new Uint8Array(bad)
                bytes[offset]^=255
                assert.throws(()=>r.receive(bad,10100))
                assert.equal(r.confirmed.tick,0)
                assert.equal(r.confirmed.hash,hash)
                assert.ok(r.spectate(10100).every(Number.isFinite))
            }
            r.receive(packet,10200)
            assert.equal(r.confirmed.hash,m.game.hash)
            assert.equal(r.receiveStream(packet,10201,()=>assert.fail()),false)
            assert.ok(before.every(Number.isFinite))
        } finally {r.dispose();m.game.dispose()}
    })
}
test('invalid seat rejected before allocating a session',()=>{
    for(const seat of [-1,0.5,2]) assert.throws(()=>new Replica(rt,'racing',2,seat))
})
