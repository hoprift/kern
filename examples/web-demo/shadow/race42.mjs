// Injected into the local driving module. All scene queries use its live course bindings.
const packets=new WeakMap()
function state(car){
    if(!packets.has(car))packets.set(car,new Float64Array(80))
    const p=packets.get(car), s=car.spec
    p.set([car.distance,car.x,car.v,car.lateral,car.yaw,car.yawRate,car.steer,car.slip,
        car.transfer,car.lock??0,car.kick,car.driftDir,car.gear,car.shift,+car.brakeHeld,car.turbo,
        s.accel,s.brake,s.top,s.grip,s.response,s.drift,s.rough,s.aero])
    p.set([car.nitro,s.nitroTop,0,car.lift,car.vertical??0,+car.air,0,21,0,0,0,0],36)
    p.set([1,car.limiter??0,0,car.hit,car.recovery??0,car.exitTime??0,car.counterTime??0,
        car.oversteer??0,car.releaseTime??0,car.wallSide??0,0,0,car.unsettled],48)
    p.set([car.prevSteer,car.prevGas,car.coast??0,0,0,+(!!car.perfect&&car.turboLabel==='PERFEKTER DRIFT'),car.tow],73)
    return p
}
function syncMotion(c,p){
    ;[c.yawRate,c.steer,c.slip,c.transfer,c.lock,c.kick,c.driftDir,c.gear,c.shift,c.brakeHeld,c.turbo]=p.subarray(5,16)
    c.nitro=p[36]
    c.limiter=p[49]
    ;[c.hit,c.recovery,,c.counterTime,c.oversteer,c.releaseTime,c.wallSide]=p.subarray(51,58)
    c.unsettled=p[60]
    ;[c.prevSteer,c.prevGas,c.coast]=p.subarray(73,76)
}
const powerRow=new Float64Array(12)
const grids=new WeakMap()
function gridStep(bots,car,elapsed,goal){
    if(!grids.has(bots))grids.set(bots,{grid:new Float64Array(10+bots.length*32),contacts:new Float64Array(bots.length*16)})
    const {grid,contacts}=grids.get(bots)
    grid.set([length,goal,elapsed,car.distance,car.x,car.v,handling.top,handling.nitroTop,handling.accel,handling.brake])
    for(const [i,b] of bots.entries()){
        const old=b.d,a=wrap(old),style=b.style??styles[b.i]
        const row=grid.subarray(10+32*i,42+32*i)
        const link=contacts.subarray(16*i,16*i+16)
        if(!elapsed||elapsed<=1/120)link.fill(0)
        link[4]=b.x;link[9]=old;link[8]=0
        row.fill(0)
        ;[row[10],row[11]]=limits(old,b.x)
        row.set([old,b.x,b.speed??0])
        if(b.finish||b.power){row[31]=1;continue}
        b.gridD??=old
        b.reserve??=style==='strategist'?2.8:1.75
        if(car.launched&&!b.launched)launch(b,0)
        const gap=relative(old,car.distance),counter=gap<0&&gap> -36&&elapsed<b.counterUntil
        let lane
        if(a>=layout.fork-108&&a<layout.fork+layout.span){
            const upper=forked(old)?b.x*layout.side>0:style==='risk'||style==='technician'||counter&&car.x*layout.side<0
            lane=upper?(deckGates.find(([offset])=>a<layout.fork+offset+3)??deckGates.at(-1))[1]:-3.3*layout.side
        }
        if(a>=layout.cut-88&&a<layout.cut+160)lane=style==='risk'||style==='hunter'&&(counter||dirt(old)&&b.x< -1.6)?-4.5:2
        lane=eventLane(old,b.x,b.speed,elapsed,style)??lane
        if(course.express&&a>=88&&a<258&&style==='risk')lane=gateLane(elapsed+(221-a)/Math.max(20,b.speed||0))>15?11.8:18.3
        const side=b.i%2?1:-1
        if(citySplit(old,78))lane=4.75*(citySplit(old,22)?Math.sign(b.x)||side:side)
        const block=approach(old,108)
        const center=block?laneAt(block,elapsed+(block.d-a)/Math.max(20,b.speed||0)):0
        const pad=pads.find(([d])=>wrap(d-old)<=36)
        row.set([styles.indexOf(style),paceByLevel[b.difficulty]??1,b.gridD,turn(old+12),turn(old+60),turn(old+65),
            (alternate(old,b.x)?upperPlans:plans)[b.i][index(old)]],3)
        row.set([grade(old),+!!b.air,b.counterUntil??0,b.reserve,b.turbo??0,b.shift??0,b.slip??0,b.bodyRoll??0,b.yaw??0,
            +(lane!=null),lane??0,+!!block,center,block?block.w+1.6:0,pad?.[1]??0,pad?.[2]??0,
            +(!block&&!citySplit(old)&&!forked(old)&&!dirt(old))],12)
    }
    if(!globalThis.kernRace.raceGrid(grid))throw Error('Ungültiges KI-Feld')
    return {grid,contacts}
}
function resolveContacts(car,bots,contacts,elapsed){
    const p=state(car)
    p.set(limits(car.distance,car.x),33)
    p[38]=+!!car.boost;p[45]=+!!car.contact
    for(const [i,b] of bots.entries()){
        const row=contacts.subarray(i*16,i*16+16)
        if(car.power||b.power||b.finish){row.fill(0);continue}
        row.set([b.d,b.x,b.speed,b.lift??0])
        row.set(limits(b.d,b.x),5)
        row[7]=+!!b.air;row[8]=1
    }
    if(!globalThis.kernRace.raceContacts(p,contacts,length))throw Error('Ungültiger Verkehr')
    syncMotion(car,p)
    ;[car.distance,car.x,car.v,car.lateral]=p
    car.tow=p[79];car.draft=car.tow>.04
    if(p[46]){
        car.near=.32
        if(p[46]===2)car.slow=.24
        if(car.turbo===.32)car.turboLabel='ÜBERHOLBOOST'
        car.message='KNAPP VORBEI  +12%';car.notice=1.05
    }
    if(p[47]){car.contact=true;breakChain(car)}
    for(const [i,b] of bots.entries()){
        const row=contacts.subarray(i*16,i*16+16)
        if(!row[8])continue
        b.d=row[14];b.x=row[15];b.speed=row[2]
        b.touching=!!row[10];b.previousGap=row[11];b.rewardAt=elapsed+row[12]
        if(row[13]===2){
            car.rubUntil=elapsed+.16;car.rubSide=b.x>car.x?1:-1
            b.bodyRoll+=car.rubSide*.045
        }
    }
}
