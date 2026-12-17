export function drive(road,surfaces,specials,kern,car,input,hand,ticks){
    const [d,x,v]=car
    const time=(ticks+1)/120
    const material=surfaces.roadContact(d,x,time)
    const slope=road.grade(d)+(x*road.layout.side>0?(road.deckHeight(d+1)-road.deckHeight(d-1))/2:0)
    const pace=specials.routePace(d,x,time,road.onDeck(d,x),road.dirt(d)&&x< -1.6,
        specials.beach(d,x)&&!specials.submerged(d,x,time))
    car.set([input.x,input.gas,input.brake,hand,road.drivingTurn(d+v*0.085,x),slope,
        material.grip,material.drag,material.pull,...road.limits(d,x),pace],24)
    car[38]=+!!input.nitro
    car[42]=road.length
    const at=road.wrap(d)
    for(const lip of road.jumps)car[42]=Math.min(car[42],road.wrap(lip-at))
    car[43]=road.course.gravity??21
    if(!kern.roadTick(car))throw Error('Ungültiger Fahrzustand')
    return road.roadPoint(car[0],car[1]).p
}
