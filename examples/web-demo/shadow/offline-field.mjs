const standings=new WeakMap()
export function offlineField(c,bots,goal){
    if(!standings.has(c))standings.set(c,new Float64Array(32+12*bots.length))
    const p=standings.get(c),d=c.distance
    p.set([c.time,c.flow??0,c.flowUntil??0,c.score,0,0,d,c.x,c.v,goal,+!!(c.hit||c.contact||c.power),
        c.gear,c.furthest,+(!forked(d)&&!citySplit(d)&&!dirt(d)&&!divided(d)),+c.air,...limits(d,c.x),c.yaw])
    p[21]=c.lift;p[25]=c.lastLap
    bots.forEach((b,i)=>p.set([b.d,b.x,b.speed,+!!b.air,b.lift??0,b.finish??0,+!!b.gone,
        +(!!b.power||onDeck(d,c.x)!==onDeck(b.d,b.x))],32+12*i))
    if(!globalThis.kernRace.raceStage(7,p))throw Error('Ungültige Platzierung')
    c.flow=p[1];c.flowUntil=p[2];c.score=p[3]
    if(p[4]){
        const name=['','LACKKRATZER','AIR OVERTAKE','DOPPELSCHLAG','DRAUFGÄNGER','FOTOFINISH'][p[4]]
        c.stunt={name,earned:p[5],flow:c.flow,until:c.time+1.6}
    }
    bots.forEach((b,i)=>{
        if(!p[42+12*i])return
        b.counterUntil=p[42+12*i];b.reactionUntil=p[43+12*i];b.reaction=c.air?'?!':'!'
    })
    return p[26]
}
