// Client presentation only. Never feed audio or particle state into simulation.
const clamp = (x:number) => Math.min(1, Math.max(0,x))

export function soundPath(distance:number, lateral:number, closing:number, range:number, blocked=false) {
    const d=Math.max(0,distance)
    const falloff=clamp(1-d/Math.max(.01,range))
    return {
        pan: Math.max(-.95, Math.min(.95,lateral/Math.max(1,d))),
        gain: falloff*falloff*(blocked?.44:1),
        pitch: 1+Math.tanh(closing/64)*.18,
        cutoff: (blocked?1650:16500)/(1+d*.035),
    }
}

export function roomResponse(inside:boolean, speed=0) {
    return inside ? .82+.18*clamp(speed/55) : 0
}

const finishes = {
    concrete: {color:0xbcb4a8, pitch:620, gravity:9, life:.32, count:5},
    metal:    {color:0xffae47, pitch:3200, gravity:13, life:.24, count:9},
    wood:     {color:0xbc804b, pitch:960, gravity:11, life:.36, count:6},
    snow:     {color:0xe6f8ff, pitch:380, gravity:4, life:.39, count:5},
    asphalt:  {color:0xe2e6ee, pitch:1200, gravity:0, life:.78, count:2},
    sand:     {color:0xe2b479, pitch:780, gravity:3, life:.68, count:2},
    wet:      {color:0xa3e8ff, pitch:2300, gravity:16, life:.42, count:2},
    ice:      {color:0xbcecff, pitch:3600, gravity:8, life:.36, count:2},
} as const

export function surfaceEffect(name:string) {
    return Object.hasOwn(finishes,name) ? finishes[name as keyof typeof finishes] : finishes.concrete
}

// Fixed slots, shared by renderer-specific sprite and instancing adapters.
// A burst may replace the oldest slot in cyclic order but never allocates.
export function effectPool(capacity:number, range:number) {
    if(!Number.isInteger(capacity)||capacity<1||capacity>4096||!Number.isFinite(range)||range<=0)
        throw new RangeError('Ungültige Effektgrenzen')
    const slots=Array.from({length:capacity},(_,id)=>({
        id,life:0,duration:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,gravity:0,size:1,color:0xffffff,
    }))
    // Exclusive upper bound on occupied slots. Holes retain their stable IDs.
    let next=0,limit=capacity,end=0
    function reset(){
        next=end=0
        for(const p of slots)p.life=0
    }
    function quality(scale:number) {
        const cap=Math.max(1,Math.floor(capacity*(scale<.75?.4:scale<.95?.7:1)))
        if(cap===limit)return
        for(let i=cap;i<limit;i++)slots[i].life=0
        end=Math.min(end,cap)
        limit=cap
        next%=limit
    }
    function count(amount:number,distance:number) {
        if(!Number.isFinite(distance)||distance>=range||amount<=0)return 0
        return Math.min(limit,Math.ceil(amount*limit/capacity*clamp(2-2*distance/range)))
    }
    function take(duration:number,gravity:number) {
        end=Math.max(end,next+1)
        const p=slots[next]
        next=(next+1)%limit
        p.life=p.duration=duration
        p.gravity=gravity
        p.vx=p.vy=p.vz=0
        p.x=p.y=p.z=0
        p.size=1;p.color=0xffffff
        return p
    }
    function advance(dt:number) {
        if(!end||!Number.isFinite(dt)||dt<=0)return
        const stop=end
        end=0
        for(let i=0;i<stop;i++){
            const p=slots[i]
            if(p.life<=0)continue
            p.life=Math.max(0,p.life-dt)
            if(p.life>0)end=i+1
            p.x+=dt*p.vx;p.z+=dt*p.vz
            p.y+=dt*(p.vy-.5*p.gravity*dt)
            p.vy-=dt*p.gravity
        }
    }
    return {slots,quality,count,take,advance,reset,get end(){return end},get limit(){return limit}}
}
