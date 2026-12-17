import {init} from './sdk/index.js'
import {characterArray} from './sdk/character.js'

let kern, sim, id, summary, start, elapsed, ticks, sum2, pressed
function reset(s){
    sim?.dispose()
    sim=kern.physics(120)
    const w=sim.raw, [x,y,z]=s.from.p
    start=s.from
    if(s.game==='racing'){
        const yaw=start.angle+Math.PI
        id=w.spawn_vehicle(x,0.5,z,yaw)
        const v=start.speed*(start.reverse?-1:1)
        w.set_velocity(id,v*Math.sin(yaw),0,v*Math.cos(yaw))
    }else{
        if(w.add_static_boxes(s.boxes)!==s.boxes.length/7)throw Error('Ungültige Spielcollider')
        // Match the movement controller's implicit floor and world bounds.
        const minZ=s.context==='solo'?-68:-21
        w.add_static_box(0,-0.5,0,20,0.5,80,0)
        for(const side of [-1,1])w.add_static_box(side*16.5,0,0,0.5,40,80,0)
        for(const end of [minZ-0.5,21.5])w.add_static_box(0,0,end,20,40,0.5,0)
        id=w.spawn_character(x,y,z,0,characterArray(kern.directionalProfile))
    }
    if(!id)throw Error('Kein Akteur')
    elapsed=ticks=sum2=pressed=0
    summary={generation:s.generation,context:s.context,version:kern.version,samples:0,ticks:0,
        legacyMs:0,workerMs:0,maxDeltaM:0,maxSpeedDelta:0,firstOver10cm:null,features:{},
        boxes:s.boxes?.length/7||0,groundChecks:0,groundDifferences:0}
}

function processSample(s){
    if(s.reset)reset(s)
    if(!summary || s.generation!==summary.generation || s.serial!==summary.samples+1 ||
        !(s.dt>0 && s.dt<=0.25))throw Error('Ungültige Schrittfolge')
    const begin=performance.now(), w=sim.raw
    const previous=elapsed
    elapsed+=s.dt
    const shooting=s.game==='shooter'
    const input=shooting?kern.directionalInput(s.input,s.yaw):s.input
    pressed|=input.actions
    while((ticks+1)/120<=elapsed+1e-10){
        w.set_input(input.x,input.y,pressed|input.actions)
        pressed=0
        w.step()
        ticks++
        const state=w.entity_info(id)
        const f=Math.min(1,Math.max(0,(ticks/120-previous)/s.dt))
        const at=i=>s.from.p[i]+(s.to.p[i]-s.from.p[i])*f
        const dx=state[0]-at(0), dz=state[2]-at(2)
        const delta=Math.hypot(dx,dz,shooting?state[1]-at(1):0)
        const speed=Math.hypot(state[10],state[12])
        const reference=s.from.speed+(s.to.speed-s.from.speed)*f
        if(!Number.isFinite(delta+speed+reference))throw Error('Nicht endlicher Vergleich')
        if(shooting){
            summary.heightDeltaM=state[1]-at(1)
            if(ticks+1>elapsed*120+1e-8){
                summary.groundChecks++
                if(Boolean(w.character_state(id)[9]&1)!==s.to.grounded)summary.groundDifferences++
            }
        }else{
            const a=s.to.angle
            summary.alongM=-dx*Math.sin(a)-dz*Math.cos(a)
            summary.acrossM=dx*Math.cos(a)-dz*Math.sin(a)
        }
        summary.speedMps=speed
        summary.referenceMps=reference
        summary.maxSpeedDelta=Math.max(summary.maxSpeedDelta,Math.abs(speed-reference))
        summary.deltaM=delta
        summary.maxDeltaM=Math.max(summary.maxDeltaM,delta)
        if(delta>0.1)summary.firstOver10cm??=ticks
        sum2+=delta*delta
    }
    summary.rmsM=ticks?Math.sqrt(sum2/ticks):0
    summary.ticks=ticks
    summary.samples++
    summary.seconds=elapsed
    summary.legacyMs+=s.legacyMs
    summary.workerMs+=performance.now()-begin
    if(!shooting)summary.trackM=s.to.distance-start.distance
    if(s.aim>0.05)s.to.aim=true
    for(const key of ['air','drift','boost','reverse','slide','mantle','crouch','silent','sprint','aim'])if(s.to[key])
        summary.features[key]=(summary.features[key]||0)+1
    postMessage(summary)
}

try{
    kern=await init()
    self.onmessage=({data})=>{
        try{processSample(data)}
        catch(e){sim?.dispose();postMessage({error:String(e)});self.close()}
    }
    postMessage({ready:kern.version})
}catch(e){postMessage({error:String(e)})}
