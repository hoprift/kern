import {drive} from './road.mjs'
import {init} from './sdk/index.js'
import {characterArray} from './sdk/character.js'

// Local controller actions only. The room protocol is unchanged.

let kern, sim, id, summary, start, elapsed, ticks, sum2, pressed
let road, surfaces, specials, queries, car
let traffic
function reset(s){
    sim?.dispose()
    sim=kern.physics(120)
    const w=sim.raw, [x,y,z]=s.from.p
    start=s.from
    if(s.game==='racing'){
        const course=road.courses.find(c=>c.id===s.context)
        if(!course)throw Error('Unbekannte Strecke')
        if(road.course!==course)queries.loadCourse(course)
        car=new Float64Array(80)
        traffic=undefined
        car.set(s.initial)
        car.set(s.flight,36)
        car[63]=car[0]
    }else{
        if(w.add_static_boxes(s.boxes)!==s.boxes.length/7)throw Error('Ungültige Spielcollider')
        // Match the movement controller's implicit floor and world bounds.
        const minZ=s.context==='solo'?-68:-21
        w.add_static_box(0,-0.5,0,20,0.5,80,0)
        for(const side of [-1,1])w.add_static_box(side*16.5,0,0,0.5,40,80,0)
        for(const end of [minZ-0.5,21.5])w.add_static_box(0,0,end,20,40,0.5,0)
        id=w.spawn_character(x,y,z,0,characterArray({...kern.directionalProfile,crouch_height:1.18}))
    }
    if(s.game==='shooter'&&!id)throw Error('Kein Akteur')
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
    for(const e of s.impacts||[]){
        const d=car[0]-(car[2]?(car[12]===-1?-1:1)*e.back:0)
        const event=new Float64Array([e.dx,e.dv,e.back,+e.hard,+e.fresh,...road.limits(d,car[1]),road.length,e.boost])
        if(!kern.partyImpact(car,event))throw Error('Ungültiger Kontakt')
        summary.contacts=(summary.contacts||0)+1
    }
    const input=shooting?kern.arenaInput(s.input,s.yaw,s.aim,s.silent):s.input
    pressed|=shooting?input.actions&2:input.actions
    while((ticks+1)/120<=elapsed+1e-10){
        let state,px,pz,speed
        if(shooting){
            w.set_input(input.x,input.y,(pressed|input.actions)>>>0)
            w.step()
            state=w.entity_info(id)
            px=state[0];pz=state[2];speed=Math.hypot(state[10],state[12])
        }else{
            let p=drive(road,surfaces,specials,queries,kern,car,input,pressed|input.actions,ticks)
            if(s.bots?.length){
                if(traffic?.length!==s.bots.length*16)traffic=new Float64Array(s.bots.length*16)
                for(const [i,row] of s.bots.entries()){
                    traffic.set(row,i*16)
                    if(row[8])traffic.set(road.limits(row[0],row[1]),i*16+5)
                }
                car.set(road.limits(car[0],car[1]),33)
                if(!kern.traffic(car,traffic,road.length))throw Error('KI-Vergleich fehlgeschlagen')
                summary.trafficTicks=(summary.trafficTicks||0)+1
                p=road.roadPoint(car[0],car[1]).p
            }
            px=p.x;pz=p.z;speed=car[2]
            summary.liftM=car[39]
            summary.nitro=car[36]
            summary.predictedTrackM=car[0]-start.distance
            summary.predictedLateralM=car[1]
            summary.maxSlip=Math.max(summary.maxSlip||0,Math.abs(car[7]))
        }
        pressed=0
        ticks++
        const f=Math.min(1,Math.max(0,(ticks/120-previous)/s.dt))
        const at=i=>s.from.p[i]+(s.to.p[i]-s.from.p[i])*f
        const dx=px-at(0), dz=pz-at(2)
        const delta=Math.hypot(dx,dz,shooting?state[1]-at(1):0)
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
    if(location.search==='?racing'){
        road=await import('/route.js')
        surfaces=await import('/chassis.js')
        specials=await import('/specials.js')
        const driver=await import('/driving.js'), pads=await import('/pads.js'), obstacles=await import('/obstacles.js')
        queries={loadCourse:driver.loadCourse,brakeSpeed:driver.brakeSpeed,padAt:pads.padAt,
            get obstacles(){return obstacles.obstacles},laneAt:obstacles.laneAt,eruption:obstacles.eruption}
    }
    kern=await init()
    self.onmessage=({data})=>{
        try{processSample(data)}
        catch(e){sim?.dispose();postMessage({error:String(e)});self.close()}
    }
    postMessage({ready:kern.version})
}catch(e){postMessage({error:String(e)})}
