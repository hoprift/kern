// Deterministic transport simulation, not a TCP packet-loss measurement.
// Messages arrive in order within a channel. Drop individual application messages.
import assert from 'node:assert/strict'
import { loadNodeRuntime } from '../../tools/node-runtime.ts'
import { Match, Replica, CommandGate, neutral } from '../../packages/engine-runtime/src/network.ts'
import { runReplay } from '../../packages/engine-runtime/src/replay.ts'

const runtime = await loadNodeRuntime()
const interactions = process.argv.includes('--physics')
function run(scene,hz,delay,loss) {
    let seed=27134
    const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
    const match=new Match(runtime,scene,4,hz,interactions)
    const replicas=Array.from({length:4},(_,i)=>new Replica(runtime,scene,4,i,hz,interactions))
    const gates=replicas.map(()=>new CommandGate())
    const seq=new Uint32Array(4), words=new Uint16Array(4).fill(neutral)
    const last=new Float64Array(4), queue=new Map(), ready=new Uint32Array(8)
    let now=0,dropped=0,bytes=0,sent=0,base=0
    const hashes=[match.game.hash]
    function send(channel,deliver) {
        sent++
        if (random()<loss) {dropped++;return}
        const latency=delay*(.5+random())
        const slot=ready[channel]=Math.max(ready[channel],now+Math.max(1,Math.round(latency*hz/1000)))
        if(!queue.has(slot)) queue.set(slot,[])
        queue.get(slot).push(deliver)
    }
    const request=replicas.map((_,i)=>missing=>send(i+4,()=>publish(i,missing)))
    function publish(i,from) {
        const packet=match.packet(from,true)
        bytes+=packet.byteLength
        send(i,()=>{
            const replica=replicas[i]
            const applied=replica.receiveStream(packet,now*1000/hz,request[i])
            if(applied) assert.equal(replica.confirmed.hash,hashes[replica.confirmed.tick])
        })
    }
    try {
        match.game.record()
        for(const r of replicas) r.receive(match.packet(0,true),0)
        for(now=1;now<=hz*38;now++){
            for(const deliver of queue.get(now)??[]) deliver()
            queue.delete(now)
            if(now%(hz/4)===0) replicas.forEach((r,i)=>r.pollStream(now*1000/hz,request[i]))
            if(match.done) {
                if(replicas.every(r=>r.done)) break
                continue
            }
            replicas.forEach((r,i)=>{
                const input={x:i===3?0:Math.floor(now*4/hz+i)%3-1,y:i===3?0:1,actions:0}
                const view=r.sample(input,now*1000/hz,buffer=>{
                    const cmd=new DataView(buffer)
                    send(i+4,()=>{
                        const id=cmd.getUint32(0,true),tick=cmd.getUint32(4,true),word=cmd.getUint16(8,true)
                        if(gates[i].accept(scene,hz,match.game.tick,base,seq[i],id,tick,word,now*1000/hz)){
                            words[i]=word
                            seq[i]=id
                            last[i]=now
                        }
                    })
                })
                assert.ok(view.every(Number.isFinite))
                if(now-last[i]>hz/2) words[i]=neutral
            })
            match.advance(words,seq)
            hashes.push(match.game.hash)
            if(match.done||now%(hz/20)===0){
                replicas.forEach((_,i)=>publish(i,base))
                base=match.game.tick
            }
        }
        assert.ok(match.done && replicas.every(r=>r.done && r.confirmed.hash===match.game.hash))
        const replay=runReplay(runtime,match.game.save())
        assert.ok(replay.ok && replay.finalHash===match.game.hash)
        const sum=key=>replicas.reduce((s,r)=>s+r[key],0)
        if(loss) assert.ok(dropped && sum('resyncs'))
        return {scene,hz,nominalRttMs:2*delay,loss,sent,dropped,resyncs:sum('resyncs'),
            corrections:sum('corrections'),snaps:sum('snaps'),bytes,hash:match.game.hash}
    } finally {match.game.dispose();for(const r of replicas)r.dispose()}
}
for(const scene of ['character','racing']) for(const hz of [60,120]) {
    for(const [delay,loss] of [[20,0],[80,.05],[150,.1]]) {
        const first=run(scene,hz,delay,loss)
        assert.deepEqual(run(scene,hz,delay,loss),first)
        console.log(JSON.stringify(first))
    }
}
