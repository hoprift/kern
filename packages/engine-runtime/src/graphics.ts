// Renderer-independent budgets. Gameplay and network visibility never use these distances.
const levels = {
    low:    { scale: .75, shadow: 0,    detail: .55, bloom: 0,    reflection: 0,   flash: 0,   haze: 1.15 },
    medium: { scale: 1,   shadow: 1024, detail: .83, bloom: 0,    reflection: .2,  flash: 1,   haze: 1.06 },
    high:   { scale: 1,   shadow: 2048, detail: 1,   bloom: .13,  reflection: .33, flash: 1.4, haze: 1 },
    ultra:  { scale: 1,   shadow: 4096, detail: 1.3, bloom: .21,  reflection: .45, flash: 1.7, haze: .95 },
} as const

export type GraphicsLevel = keyof typeof levels;
export function isGraphicsLevel(name: unknown): name is GraphicsLevel {
    return typeof name === 'string' && Object.hasOwn(levels,name)
}

export function graphicsProfile(name: string) {
    return Object.hasOwn(levels,name) ? levels[name as keyof typeof levels] : levels.medium
}

export function detailCount(distance:number, farPlane:number, detail:number, near:number, mid:number, far:number) {
    if(distance >= farPlane) return 0
    return distance > 290*detail ? far : distance > 165*detail ? mid : near
}

// Time comes from the client. Never adjust simulation or network ticks.
export function frameBudget() {
    let last=-1, span=0, frames=0, recovery=0, scale=1, target=0
    function reset() { last=-1; span=frames=recovery=0 }
    function sample(now:number,hz:number) {
        if(!Number.isFinite(now))return scale
        if(!Number.isFinite(hz)||hz<=0){ reset(); target=0; return scale=1 }
        if(target!==hz){reset();target=hz;scale=1}
        const elapsed=now-last, first=last<0
        last=now
        if(first||elapsed<=0||elapsed>1000)return scale
        span+=elapsed
        frames++
        if(span<1800)return scale
        const fps=1000*frames/span
        recovery=fps>=hz*.97?recovery+1:0
        span=frames=0
        if(fps<hz*.84)scale=Math.max(.6,scale-.1)
        else if(recovery>=3){scale=Math.min(1,scale+.05);recovery=0}
        return scale
    }
    return {sample,reset}
}

// Reuse the last shadow map between updates. A camera cut always wins.
export function shadowClock() {
    let elapsed=Infinity
    return (dt:number,moving:boolean,cut=false)=>{
        elapsed+=Math.max(0,dt)
        const step=moving?1/60:.25
        if(!cut&&elapsed+1e-6<step)return false
        elapsed=cut||elapsed>=step*2?0:elapsed-step
        return true
    }
}

// Seconds of render time only. Keep fractional progress, drop missed updates.
export function presentationClock() {
    let first=true, phase=0
    return (dt:number,hz:number,cut=false)=>{
        if(first||cut){ first=false; phase=0; return true }
        if(!Number.isFinite(dt*hz)||dt<=0||hz<=0)return false
        phase+=dt*hz
        if(phase<1-1e-8)return false
        phase=Math.max(0,phase-Math.floor(phase+1e-8))
        return true
    }
}

// Draw deadlines use the original phase. Never catch up by drawing a burst.
export function framePacer(){
    let last=-Infinity,next=0,rate=0
    return (now:number,hz:number,cut=false)=>{
        if(!Number.isFinite(now))return false
        if(!Number.isFinite(hz)||hz<=0){ rate=0; last=now; return true }
        const period=1000/hz
        const delay=now-next
        const reset=cut||rate!==hz||now<last||delay>=period
        if(!reset&&(delay< -Math.min(.5,period*.08)||now-last<period*.5))return false
        next=(reset?now:next)+period
        last=now
        rate=hz
        return true
    }
}

// Reduce only presentation distances. Keep a floor for nearby detail.
export function detailScale(scale:number){
    return Number.isFinite(scale)?Math.min(1,Math.max(.8,.5+.5*scale)):1
}
