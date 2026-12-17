import { strict as assert } from 'node:assert'
import { cpus } from 'node:os'
import { loadNodeRuntime } from './node-runtime.ts'
import { Match, Replica, pack } from '../packages/engine-runtime/src/network.ts'

const rt = await loadNodeRuntime()
console.log(process.version, process.platform, process.arch, cpus()[0].model)
for (const hz of [60,120]) {
    const input = { x: 0, y: 1, actions: 0 }
    const words = new Uint16Array(4).fill(pack(input)), ack = new Uint32Array(4)
    function trial() {
        const match = new Match(rt,'character',4,hz,true)
        const client = new Replica(rt,'character',4,0,hz,true)
        const begin = performance.now()
        try {
            client.receive(match.packet(0,true),0)
            for(let t=1;t<=hz*5;t++) {
                match.advance(words,ack.fill(t))
                if(t%(hz/20)===0) client.receive(match.packet(client.confirmed.tick,true),t*1000/hz)
                assert.ok(client.sample(input,t*1000/hz,()=>{}).every(Number.isFinite))
            }
            assert.equal(client.confirmed.hash, match.game.hash)
            return {ms:performance.now()-begin,hash:match.game.hash}
        } finally {client.dispose();match.game.dispose()}
    }
    const reference=trial()
    trial()
    const bytes=rt.memory.buffer.byteLength
    const timings=[]
    for(let i=0;i<9;i++){
        const result=trial()
        assert.equal(result.hash,reference.hash)
        timings.push(result.ms)
    }
    timings.sort((a,b)=>a-b)
    console.log({hz,medianMs:timings[4],bytes,growth:rt.memory.buffer.byteLength-bytes,hash:reference.hash})
}
