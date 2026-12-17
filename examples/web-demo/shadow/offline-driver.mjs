// Adapter injected in driving.js. Keep course data separate from per-car state.
import {crests,ramp} from './route.js'
import {obstacles} from './obstacles.js'
function stage(id,p){
    if(!globalThis.kernRace.raceStage(id,p))throw Error('Ungültiger Rennzustand · '+id)
}
const courses43=new Map()
function courseBatch(count){
    let batch=courses43.get(count)
    if(batch?.source===obstacles&&batch.course===course)return batch
    const scene=[deckGates.length,pads.length,obstacles.length]
    for(const [d,x] of deckGates)scene.push(layout.fork+d,x)
    for(const pad of pads)scene.push(...pad)
    for(const o of obstacles)scene.push(o.d,o.x,o.w,o.travel,+!!o.vent)
    const p=new Float64Array(scene.length+64*count)
    p.set(scene)
    const rows=Array.from({length:count},(_,i)=>p.subarray(scene.length+i*64,scene.length+(i+1)*64))
    batch={source:obstacles,course,p,rows}
    courses43.set(count,batch)
    return batch
}
function courseInput(row,c,old,d,x,v,time,mode,goal,gas=0,braking=0,steer=0,lateral=0){
    const from=wrap(old)
    row.set([old,d,x,v,length,time,course.zone,mode,+onDeck(old,c.x),+(dirt(old)&&c.x< -1.6),+!!course.express,
        layout.cut,c.furthest??old,c.spec?.top??handling.top,ramp(old),ramp(d),crests.find(mark=>mark>from)??length+1,
        course.gravity??21,c.lift??0,c.tilt??0,c.vertical??0,+!!c.air,+!!c.crestAir,+!!c.orbit,c.landing??0,
        +!!c.contact,c.hit??0,c.clearAt??0,+!!c.gateCrash,c.turbo??0,c.nitro??0,c.rings??0,c.safari??0,c.score??0,
        c.padTime??0,c.pad??0,gas,braking,steer,lateral,c.airPitch??0,c.airRoll??0,c.pitch??0,c.bodyRoll??0,
        c.unsettled??0,c.lapTimes?.length??0,+(course.id==='vegas'),c.x])
    row.set([+onDeck(old,x),course.sector.start,course.sector.end,goal,+(c.style==='strategist')],58)
}
function courseOutput(c,r){
    ;[c.lift,c.tilt,c.vertical]=r.subarray(18,21)
    c.air=!!r[21];c.crestAir=!!r[22];c.orbit=!!r[23];c.landing=r[24]
    if(r[55])obstacles[r[55]-1].hit=r[5]
    if(r[7]!==2){
        c.clearAt=r[27];c.gateCrash=!!r[28];c.turbo=r[29]
    }
    if(!c.lapTimes){
        c.d=r[1];c.speed=r[3]
        if(r[56])c.finish=r[56]
        if(r[57])c.reserve=r[57]
        return
    }
    c.crossing=r[56]
    if(r[7]===2)return
    c.furthest=r[12];c.contact=!!r[25];c.hit=r[26]
    ;[c.nitro,c.rings,c.safari,c.score,c.padTime,c.pad]=r.subarray(30,36)
    ;[c.airPitch,c.airRoll,c.pitch,c.bodyRoll,c.unsettled]=r.subarray(40,45)
    if(r[50])c.turboLabel=['','EXPRESS','SAFARI-TURBO','TRIPLE TURBO','LANDUNGSBOOST'][r[50]]
    if(r[51]===1){c.smash=c.time;c.smashLap=Math.floor(r[1]/length)}
    if(r[51])c.onCue?.('shortcut')
    if(r[52])c.onCue?.('pad',r[52])
    if(r[53])c.onCue?.('ring',r[53])
    if(r[54])c.onCue?.('perfectLanding')
    if(r[48]){
        const labels=['','TOR VERFEHLT','HÖHENROUTE','GEHEIMWEG','ABKÜRZUNG','SAVANNE '+c.safari+'/3',
            'TOR VERPASST','HINDERNIS  −28 %','KNAPP VORBEI',c.rings===3?'TRIPLE TURBO':'RING '+c.rings+'/3',
            'PERFEKTE LANDUNG','JACKPOT  +777 PTS','GÜTERZUG  ·  KONTAKT','CONTAINER  ·  KONTAKT','VERKEHR  ·  KONTAKT']
        c.message=labels[r[48]]+(r[49]&&r[48]<11?'  +'+r[49]+'%':'')
        c.notice=r[48]===1?.8:r[48]>=12?.88:r[49]?1.05:.85
    }
}
function playerCourse(c,old,d,x,v,gas,braking,steer,lateral,powered){
    const {p,rows:[r]}=courseBatch(1)
    courseInput(r,c,old,d,x,v,c.time,powered?2:0,(c.lapTimes.length+1)*length,gas,braking,steer,lateral)
    stage(1,p)
    courseOutput(c,r)
    return r
}
const playerRoute=new Float64Array(6)
function routeSample(row,k,d,x,time,sand){
    row.set([+(course.id==='factory'),+(course.id==='pirate'),+onDeck(d,x),+(dirt(d)&&x< -1.6),
        +(sand&&!submerged(d,x,time)),time],k)
}
function powerSteering(row,c,d,speed,input){
    row.set([c.power.kind,speed,c.x,...limits(d,c.x),input,c.power.left,c.gear??1,c.shift??0,brakeSpeed(d+12,c.x)])
}
function syncPower(c,row){
    c.x=row[2];c.steer=row[5];c.gear=row[7];c.shift=row[8];c.yaw=row[10];c.boost=!!row[11]
}
function advanceField(bots,car,elapsed,dt,goal){
    if(!bots.length)return
    const {grid,contacts,motion,pace,power}=gridStep(bots,car,elapsed,goal)
    const {p,rows}=courseBatch(bots.length)
    let powered=0
    for(const [i,b] of bots.entries()){
        const old=b.d,row=grid.subarray(10+32*i,42+32*i)
        b.time=elapsed
        if(!b.finish&&!b.power){
            b.x=row[1];b.speed=row[2]
            ;[b.reserve,b.turbo,b.shift,b.slip,b.bodyRoll,b.yaw]=row.subarray(15,21)
            b.boost=!!row[29]
            if(row[30]){b.reaction='?!';b.reactionUntil=elapsed+.6}
        }
        routeSample(pace,i*6,old,b.x,elapsed,beach(old,b.x))
        motion.set([old,b.x,b.speed??0,+!!b.air,roadContact(old,b.x,elapsed).drag,1,length,
            b.finish?1:b.power?2:0,b.gear??1,b.shift??0,0,0],12*i)
        if(b.power&&!b.finish)power.set([b.power.kind,old,b.x,b.speed,0,b.power.left,0,0,0,0,1,0],12*powered++)
    }
    stage(11,pace)
    for(let i=0;i<bots.length;i++)motion[12*i+5]=pace[6*i]
    stage(3,motion)
    if(powered){
        const active=power.subarray(0,powered*12)
        if(!globalThis.kernRace.raceItems(active))throw Error('Ungültiger KI-Antrieb')
        let j=0
        for(const [i,b] of bots.entries())if(b.power&&!b.finish){
            const r=active.subarray(j*12,12*++j)
            motion[12*i]=r[1]
            powerSteering(r,b,r[1],r[3],0)
        }
        stage(12,active)
    }
    let j=0
    for(const [i,b] of bots.entries()){
        const m=motion.subarray(12*i,12*i+12),r=rows[i]
        if(b.finish){b.d=m[0];b.speed=m[2];r[7]=3;continue}
        b.gear=m[8];b.shift=m[9]
        if(b.power){
            const a=power.subarray(12*j,12*++j)
            syncPower(b,a)
            m[2]=a[1]
        }
        courseInput(r,b,b.d,m[0],b.x,m[2],elapsed,b.power?2:1,goal)
    }
    stage(1,p)
    for(const [i,b] of bots.entries())if(!b.finish)courseOutput(b,rows[i])
    if(car.spec)resolveContacts(car,bots,contacts,elapsed)
}
const skillRow=new Float64Array(40)
function skills(c,curve){
    const p=skillRow
    p.set([c.time,c.flow??0,c.flowUntil??0,c.score,0,0,+pass(c.distance),c.driftLinks??0,c.linkUntil??0,
        c.hit,+c.contact,+c.dirty,c.combo,c.chain,c.driftPoints,c.turbo,c.precision,c.slip,+c.air,c.v,c.yaw,c.lateral,
        c.prevGas,curve,c.kick,c.driftDir,c.corner,c.line,c.nitro,+(inSector(c.distance)||Math.min(wrap(c.distance),length-wrap(c.distance))<95),+!!c.perfect])
    p[36]=c.angle;p[37]=c.x
    stage(6,p)
    c.flow=p[1];c.flowUntil=p[2];c.score=p[3]
    if(p[4])c.stunt={name:'SHOWTIME',flow:c.flow,earned:p[5],until:c.time+1.6}
    c.driftLinks=p[7];c.linkUntil=p[8];c.dirty=!!p[11]
    ;[c.combo,c.chain,c.driftPoints,c.turbo,c.precision]=p.subarray(12,17)
    ;[c.corner,c.line,c.nitro]=p.subarray(26,29)
    c.perfect=!!p[30];c.angle=p[36]
    if(p[31])c.turboLabel=['','DRIFT-TURBO 1','DRIFT-TURBO 2','DRIFT-TURBO 3','PERFEKTER DRIFT','BERGDRIFT ×2','KURVENAUSGANG'][p[31]]
    if(p[32]){
        c.onCue?.('drift',c.perfect)
        c.message='DRIFT ×'+c.combo+' · '+p[32]+'  +'+p[33]+'%';c.notice=1.05
    }
    if(p[34]){c.message=(p[34]===14?'IDEALLINIE':'SAUBERE KURVE')+'  +'+p[34]+'%';c.notice=1.05}
}
