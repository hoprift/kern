const clamp=(x:number,max=100)=>Math.max(0,Math.min(max,x))
export interface ClimatePlan {seed:number;dayTicks:number;seasonDays:number}
export function climateAt(plan:ClimatePlan,tick:number,x=0,z=0){
    const {seed,dayTicks,seasonDays}=plan
    if(![tick,dayTicks,seasonDays,seed].every(Number.isSafeInteger)||tick<0||dayTicks<4||seasonDays<1||
        ![x,z].every(Number.isFinite))throw Error('Climate parameters')
    const days=tick/dayTicks
    const hour=(tick%dayTicks)*24/dayTicks
    const season=Math.floor(days/seasonDays)%4
    // Interpolate pressure cells advected eastward at 600 metres per game day.
    const cell=days*3-x/200-z/800
    function sample(i:number){
        let n=Math.imul(i^seed,0x45d9f3b)
        n=Math.imul(n^(n>>>16),0x45d9f3b)
        return ((n^(n>>>16))>>>0)/4294967296
    }
    const i=Math.floor(cell), t=cell-i
    const pressure=sample(i)+(sample(i+1)-sample(i))*t*t*(3-2*t)
    const rain=clamp((.52-pressure)*3,1)
    const daylight=Math.max(0,Math.sin((hour-6)*Math.PI/12))
    const temperature=[12,24,10,-3][season]+(daylight-.4)*12-rain*5
    const weather=rain>0?(temperature<0?'snow':'rain'):pressure<.6?'mist':'clear'
    return {hour,day:Math.floor(days),season:['spring','summer','autumn','winter'][season],
        rain,daylight,temperature,weather} as const
}
export type ClimateSample=ReturnType<typeof climateAt>
export interface Habitat {water:number;plants:number;grazers:number;predators:number}
export function stepHabitat(h:Habitat,c:ClimateSample,dt:number){
    if(![h.water,h.plants,h.grazers,h.predators,dt].every(v=>Number.isFinite(v)&&v>=0)||dt>1)
        throw Error('Habitat step')
    const water=clamp(h.water+dt*(c.rain*2-.01*Math.max(0,c.temperature)))
    const growth=c.daylight*water/100*clamp(1-Math.abs(c.temperature-20)/22,1)
    return {water,plants:clamp(h.plants+dt*(growth*(100-h.plants)*.05-h.grazers*.02)),
        grazers:clamp(h.grazers+dt*h.grazers*((h.plants-25)*.0006-h.predators*.001)),
        predators:clamp(h.predators+dt*h.predators*(h.grazers-15)*.0004)}
}
export interface LifeState {
    health:number; hunger:number; thirst:number; energy:number
    wound:number; illness:number; bodyTemperature:number
}
export function newLife():LifeState{
    return {health:100,hunger:100,thirst:100,energy:100,wound:0,illness:0,bodyTemperature:37}
}
export function stepLife(s:LifeState,dt:number,ambient=20,effort=0,wet=false){
    if(![...Object.keys(newLife()).map(k=>s[k as keyof LifeState]),dt,ambient,effort].every(Number.isFinite)
        ||dt<0||dt>1||effort<0||effort>1)throw Error('Life step')
    if(s.health<=0)return {...s}
    const bodyTemperature=s.bodyTemperature+(37+(ambient-20)*(wet?.18:.08)+effort+s.illness*.02-s.bodyTemperature)*dt*.04
    const exposure=Math.max(0,35-bodyTemperature,bodyTemperature-39)
    const hunger=clamp(s.hunger-dt*(.09+.1*effort))
    const thirst=clamp(s.thirst-dt*(.14+.2*effort+Math.max(0,ambient-28)*.01))
    const illness=clamp(s.illness+dt*(exposure*.2+s.wound*.004-.04))
    const wound=clamp(s.wound-dt*.02)
    const energy=clamp(s.energy+dt*(1-4*effort-illness*.02))
    const regen=Math.min(hunger,thirst)>60&&!wound&&!illness&&!exposure?.45:0
    const health=clamp(s.health+dt*(regen-.7*(Number(!hunger)+Number(!thirst))-exposure-wound*.02-illness*.008))
    return {health,hunger,thirst,energy,wound,illness,bodyTemperature}
}

export interface SocialEvent {actor:string;target:string;value:number;tick:number}
export function createSociety(roster:Record<string,string>,history:SocialEvent[]=[]){
    const members=new Map(Object.entries(roster))
    const log:SocialEvent[]=[]
    const trust=new Map<string,number>(),relations=new Map<string,number>()
    const key=(a:string,b:string)=>JSON.stringify([a,b])
    function remember(e:SocialEvent){
        const {actor,target,value,tick}=e
        const a=members.get(actor),b=members.get(target)
        if(!a||!b||actor===target||!Number.isSafeInteger(tick)||tick<(log.at(-1)?.tick??0)||
            !Number.isFinite(value)||Math.abs(value)>100)throw Error('Social event')
        const change=(map:Map<string,number>,id:string,delta:number)=>
            map.set(id,Math.max(-100,Math.min(100,(map.get(id)??0)+delta)))
        change(trust,key(target,actor),value)
        if(a!==b)change(relations,JSON.stringify([a,b].sort()),value*.5)
        log.push({...e})
    }
    history.forEach(remember)
    function attitude(observer:string,other:string){
        const a=members.get(observer),b=members.get(other)
        if(!a||!b)throw Error('Unknown member')
        const score=(trust.get(key(observer,other))??0)+(a===b?40:relations.get(JSON.stringify([a,b].sort()))??0)
        return score>=25?'ally':score<=-25?'enemy':'neutral'
    }
    function squad(leader:string,target:string,available:string[]){
        const allies=[...new Set(available)].filter(id=>id!==leader&&id!==target&&attitude(id,leader)==='ally').sort()
        return [leader,...allies].map((id,i)=>({id,target,role:attitude(id,target)!=='enemy'?'observe':
            i===0?'suppress':i%2?'flank-left':'flank-right'}))
    }
    return {remember,attitude,squad,save:()=>structuredClone(log)}
}
