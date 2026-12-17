import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CommandGate, neutral, pack, validCommand } from '../src/network.ts'
import { Match, Replica } from '../src/network.ts'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'

const runtime = await loadNodeRuntime()
for (const scene of ['character','racing'] as const) for (const hz of [60,120]) {
    test(scene+' historic actors and compact stream at '+hz,()=>{
        const m=new Match(runtime,scene,2,hz)
        const r=new Replica(runtime,scene,2,1,hz)
        try {
            const hash=m.game.hash
            assert.ok(Math.abs(m.game.rewindGap(0,0,1)! - (scene==='racing' ? .6 : .5))<1e-5)
            assert.equal(m.game.rewindGap(0,0,0),null)
            assert.equal(m.game.rewindRay(0,0,[-1,0,0],5)?.seat,1)
            assert.equal(m.game.hash,hash)
            assert.equal(m.game.rewindRay(1,0,[-1,0,0],5),null)
            assert.equal(m.game.rewindRay(0,2,[-1,0,0],5),null)
            r.receive(m.packet(0,true),0)
            for(let t=0;t<hz*3;t++){
                m.advance(Uint16Array.of(pack({x:0,y:1,actions:t===hz*2?64:0}),neutral),Uint32Array.of(t,t))
                if(t+1===hz/4) assert.ok(m.game.rewindRay(0,0,[-1,0,0],5))
                if(t+1===hz/4+1) {
                    assert.equal(m.game.rewindRay(0,0,[-1,0,0],5),null)
                    assert.equal(m.game.rewindGap(0,0,1),null)
                }
                if(t%6!==5) continue
                const base=r.confirmed.tick, packet=m.packet(base,true)
                assert.ok(packet.byteLength < m.packet(base).byteLength)
                r.receive(packet,(t+1)*1000/hz)
                assert.equal(r.confirmed.hash,m.game.hash)
                assert.deepEqual(r.spectate(1e6+t),m.positions)
            }
        } finally {r.dispose();m.game.dispose()}
    })
}
for (const scene of ['character','racing'] as const) test(scene + ' corrections only change displayed local poses', () => {
    const m = new Match(runtime,scene,2)
    const r = new Replica(runtime,scene,2,0)
    const idle = new Uint16Array(2).fill(neutral), seq = new Uint32Array(2)
    try {
        while(m.game.tick<130) m.advance(idle,seq)
        r.receive(m.packet(0),0)
        const move = {x:0,y:1,actions:0}
        r.sample(move,0,()=>{})
        r.sample(move,120,()=>{})
        seq[0]=2
        for(let i=0;i<9;i++) m.advance(idle,seq)
        r.receive(m.packet(130),150)
        const sample = (ms:number) => r.sample({...move,y:0},ms,()=>{})[2]
        assert.equal(r.corrections,1)
        const start = sample(150), middle = sample(210), end = sample(270)
        assert.notEqual(start,end)
        assert.ok(Math.abs((start+end)/2-middle)<1e-5)
        assert.equal(end,m.positions[2])
        assert.equal(r.confirmed.hash,m.game.hash)
    } finally {r.dispose();m.game.dispose()}
})

test('gate rejects illegal actions, unpublished ticks, sequence jumps and floods without poisoning state', () => {
    const gate = new CommandGate()
    for (const word of [NaN, -1, 1.1, 2**32+neutral, 15]) assert.equal(validCommand(word), false)
    const accept = (seq: number,tick: number,actions=0,now=100) =>
        gate.accept('character',60,160,150,1,seq,tick,pack({x:0,y:1,actions}),now)
    assert.ok(!accept(2,151) && !accept(1,100) && !accept(500,100) && !accept(2,39))
    assert.ok(!accept(2,100,1) && !accept(2,100,128))
    assert.ok(accept(2,100,6) && !accept(3,99))
    for (let i=3;i<34;i++) assert.ok(accept(i,100))
    assert.ok(!accept(34,100) && accept(34,100,64,110))
    assert.ok(!gate.accept('racing',60,160,150,34,35,100,pack({x:0,y:1,actions:2}),200))
})
