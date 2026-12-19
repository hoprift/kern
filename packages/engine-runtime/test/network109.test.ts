import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, Replica, neutral } from '../src/network.ts'
import { runReplay } from '../src/replay.ts'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'

const runtime = await loadNodeRuntime()
for (const scene of ['character','racing'] as const) for (const hz of [60,120]) {
    test('lost final packet and repair converge with replay: '+scene+' '+hz,()=>{
        const match = new Match(runtime,scene,2,hz)
        const replica = new Replica(runtime,scene,2,1,hz)
        const words = new Uint16Array(2).fill(neutral), seq = new Uint32Array(2)
        const bases:number[] = []
        const request = (base:number)=>bases.push(base)
        try {
            match.game.record()
            const compact = hz===120
            replica.pollStream(10,request)
            replica.pollStream(759,request)
            assert.deepEqual(bases,[])
            replica.pollStream(760,request)
            assert.deepEqual(bases,[0])
            assert.ok(replica.receiveStream(match.packet(0,compact),800,request))
            assert.equal(replica.recoveries,1)
            assert.throws(()=>replica.pollStream(NaN,request))
            while(!match.done) {
                match.advance(words,seq)
                if(!match.done && match.game.tick%(hz/20)===0) {
                    const now=800+match.game.tick*1000/hz
                    replica.receiveStream(match.packet(replica.confirmed.tick,compact),now,request)
                    replica.pollStream(now,request)
                }
            }
            const base=replica.confirmed.tick
            assert.ok(base>0 && base<match.game.tick)
            const t=800+base*1000/hz
            replica.pollStream(t+749,request)
            assert.deepEqual(bases,[0])
            for(const delay of [750,751,1049,1050]) replica.pollStream(t+delay,request)
            assert.deepEqual(bases,[0,base,base])
            assert.equal(replica.recovering,true)
            const packet=match.packet(base,compact)
            const invalid=packet.slice(0)
            new Uint8Array(invalid)[8]^=1
            assert.throws(()=>replica.receiveStream(invalid,t+1100,request))
            assert.equal(replica.confirmed.tick,base)
            assert.equal(replica.recovering,true)
            assert.ok(replica.receiveStream(packet,t+1150,request))
            assert.equal(replica.recoveries,2)
            assert.equal(replica.recovering,false)
            assert.equal(replica.done,true)
            assert.equal(replica.confirmed.hash,match.game.hash)
            assert.equal(replica.receiveStream(packet,t+1200,request),false)
            replica.pollStream(t+5000,request)
            assert.equal(bases.length,3)
            const replay=runReplay(runtime,match.game.save())
            assert.ok(replay.ok)
            assert.equal(replay.finalHash,replica.confirmed.hash)
        } finally { replica.dispose(); match.game.dispose() }
    })
}
