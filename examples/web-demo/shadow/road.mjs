export function drive(road,surfaces,specials,queries,kern,car,input,hand,ticks,time=(ticks+1)/120){
    const [d,x,v]=car
    const wasAir=car[41]
    const material=surfaces.roadContact(d,x,time)
    const limits=road.limits(d,x)
    if(material.curb && !wasAir){
        const edge=Math.min(x-limits[0],limits[1]-x)
        const t=Math.max(0,Math.min(1,(.48-edge)/.38)), load=t*t*(3-2*t)
        material.grip*=1-.09*load
        material.drag+=load*v*.013
    }
    const slope=road.grade(d)+(x*road.layout.side>0?(road.deckHeight(d+1)-road.deckHeight(d-1))/2:0)
    const pace=specials.routePace(d,x,time,road.onDeck(d,x),road.dirt(d)&&x< -1.6,
        specials.beach(d,x)&&!specials.submerged(d,x,time))
    car.set([input.x,input.gas,input.brake,hand,road.drivingTurn(d+v*0.085,x),slope,
        material.grip,material.drag,material.pull,...limits,pace],24)
    car[48]=queries.brakeSpeed(d+v*.3,x)
    car[50]=+material.ice
    car[38]=+!!input.nitro
    car[42]=road.length
    const at=road.wrap(d)
    car[61]=road.length
    for(const crest of road.crests)if(crest>at)car[61]=Math.min(car[61],crest-at)
    for(const lip of road.jumps)car[42]=Math.min(car[42],road.wrap(lip-at))
    car[43]=road.course.id==='moon'&&at>1500?20:(road.course.gravity??21)
    if(!kern.roadTick(car))throw Error('Ungültiger Fahrzustand bei Schritt '+ticks)
    const end=car[0],lane=car[1]
    // The game's contact() mutates obstacle.hit. Query geometry only.
    if(!wasAir){
        const nose=road.wrap(d+2)
        const obstacle=queries.obstacles.find(o=>nose<o.d&&nose+end-d>=o.d)
        if(obstacle && (!obstacle.vent||queries.eruption(obstacle,time)>0))
            car[65]=+(Math.abs(lane-queries.laneAt(obstacle,time))<obstacle.w+1)
        car[64]=queries.padAt(d,end,lane)
        const hazard=specials.specialHazard(d,end,lane,time)
        car[66]=hazard==='GÜTERZUG'?2:+!!hazard
        if(car[66]===2)car[64]=d+Math.max(0,specials.stopLine-at)
    }
    car[67]=+!!road.gateHit(d,end,lane,time)
    if(road.onDeck(d,x)&&car[69]){
        for(const [offset,target] of road.deckGates){
            const mark=road.layout.fork+offset
            if(at<mark && at+end-d>=mark)car[67]=Math.abs(lane-target)>2.1?2:3
        }
    }
    if(road.course.zone===9 && car[69]){
        for(const [mark,target] of specials.checkpoints){
            if(at<mark && at+end-d>=mark)car[67]=Math.abs(lane-target)>4.5?4:5
        }
    }
    if((car[64]||car[65]||car[66]||car[67])&&!kern.roadEvents(car))throw Error('Ungültiger Streckenkontakt')
    return road.roadPoint(car[0],car[1]).p
}
