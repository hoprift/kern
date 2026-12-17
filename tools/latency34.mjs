// Feed the same four-player Kern trial snapshots to the real, read-only remote pose buffers.
import assert from 'node:assert/strict'
import {queuePose,moveRemote} from '../../racing/remote-motion.js'
import {createMotionBuffer} from '../../shooter/remote-motion.js'
import {Match,Replica,pack} from '../packages/engine-runtime/src/network.ts'
import {loadNodeRuntime} from './node-runtime.ts'

const runtime=await loadNodeRuntime()
function run(scene,rtt,loss){
    const hz=120, server=new Match(runtime,scene,4,hz,true)
    const viewer=new Replica(runtime,scene,4,0,hz,true,true)
    const cars=[], buffers=[], queue=[], seq=new Uint32Array(4)
    for(let i=0;i<4;i++){
        const [x,,z]=server.positions.subarray(i*7)
        cars.push({d:-z,x,yaw:0,lift:0})
        buffers.push(createMotionBuffer())
    }
    let worst=null,previous=server.positions.slice(),largestStep=0
    const differences=[], adjusted=[], serverErrors=[]
    let seed=34175,base=0,dropped=0,frames=0,max=0,sum=0,ready=0
    const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
    function send(t){
        const stamp=t*1000/hz
        if(t && !server.done && (random()<loss || (loss && t>=600 && t<660))){dropped++;return}
        ready=Math.max(ready,stamp+rtt*(.25+.5*random()))
        // Bundle missing history on the next delivered update, preserving channel order.
        queue.push({stamp,ready,packet:server.packet(base,true),positions:server.positions.slice()})
        base=server.game.tick
    }
    try{
        send(0)
        for(let t=1;t<=hz*35;t++){
            const now=t*1000/hz
            if(!server.done){
                const inputs=seq.map((_,i)=>pack({x:Math.floor(t/90+i)%3-1,y:1,actions:0}))
                server.advance(new Uint16Array(inputs),seq.fill(t))
                if(t%6===0||server.done)send(t)
            }
            while(queue[0]?.ready<=now){
                const {stamp,packet,positions}=queue.shift()
                viewer.receive(packet,now)
                for(let j=7;j<positions.length;j+=7)largestStep=Math.max(largestStep,Math.hypot(previous[j]-positions[j],previous[j+2]-positions[j+2]))
                previous=positions
                for(let i=1;i<4;i++){
                    const [x,y,z]=positions.subarray(i*7)
                    if(scene==='racing'){
                        const last=cars[i].last
                        const speed=last?(last.z-z)*1000/(stamp-last.stamp):0
                        queuePose(cars[i],[-z,x,speed,0,0,0,0,0,0,0],stamp,now)
                        cars[i].last={stamp,z}
                    }else buffers[i].push({x,y,z,stamp,index:0},now)
                }
            }
            if(viewer.confirmed.tick){
                const view=viewer.spectate(now,scene==='character')
                for(let i=1;i<4;i++){
                    const car=cars[i]
                    if(scene==='racing')moveRemote(car,now,1/hz,Infinity,now/1000)
                    const pose=scene==='racing'?{x:car.x,z:-car.d}:buffers[i].sample(now)
                    const difference=Math.hypot(view[7*i]-pose.x,view[7*i+2]-pose.z)
                    assert.ok(Number.isFinite(difference))
                    if(difference>max)worst={t,i,client:pose.z,kern:view[7*i+2],received:previous[7*i+2]}
                    const local=viewer.observePosition(i,now,1/hz)
                    const error=Math.hypot(local[0]-pose.x,local[2]-pose.z)
                    assert.ok(Number.isFinite(error))
                    serverErrors.push(Math.hypot(local[0]-server.positions[i*7],local[2]-server.positions[i*7+2]))
                    adjusted.push(error)
                    differences.push(difference)
                    max=Math.max(max,difference)
                    sum+=difference**2;frames++
                }
            }
            if(viewer.done)break
        }
        assert.ok(frames>1000&&server.done&&viewer.done&&(!loss||dropped))
        if(scene==='character')assert.ok(largestStep>50 && max<5)
        assert.equal(viewer.confirmed.hash,server.game.hash)
        differences.sort((a,b)=>a-b)
        adjusted.sort((a,b)=>a-b)
        const observerMax=adjusted.at(-1),observerP95=adjusted[Math.floor(.95*frames)]
        serverErrors.sort((a,b)=>a-b)
        const serverP95=serverErrors[Math.floor(.95*frames)]
        assert.ok(Number.isFinite(serverP95) && serverP95>0)
        assert.ok(observerMax<.001 && observerMax<max && observerP95<differences[Math.floor(.95*frames)])
        return {scene,rtt,loss,dropped,frames,serverP95,observerMax,observerP95,max,worst,largestStep,p95:differences[Math.floor(.95*frames)],rms:Math.sqrt(sum/frames),hash:server.game.hash}
    }finally{viewer.dispose();server.game.dispose()}
}
for(const scene of ['racing','character']){
    const results=[]
    for(const [delay,loss] of [[40,0],[160,.05],[300,.1]]){
        const stats=run(scene,delay,loss)
        assert.deepEqual(run(scene,delay,loss),stats)
        results.push(stats.hash)
        console.log(JSON.stringify(stats))
    }
    assert.equal(new Set(results).size,1)
}
