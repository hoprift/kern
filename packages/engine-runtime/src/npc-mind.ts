import {planNpc,type Navigation} from './navigation.ts'

interface Point {x:number;y:number;z:number}
/** The nearest actor controls visibility, the closest one in the height band is a target. */
export function scanNpcTargets<P extends Point & {health:number}>(a:Point,players:readonly {player:P}[],height:number){
    let d2=Infinity,targetDistance=Infinity,p:P|undefined
    for(const {player:q} of players){
        if(q.health<=0)continue
        const distance=(q.x-a.x)**2+(q.z-a.z)**2
        if(distance<d2)d2=distance
        if(distance<targetDistance&&Math.abs(q.y-a.y)<height){
            targetDistance=distance
            p=q
        }
    }
    return {d2,targetDistance,p}
}

/** Stagger distant animals at 8 Hz and preserve respawn timers worldwide. */
export function wildlifeStep(hp:number,d2:number,t:number,dt:number,i:number){
    if(hp>0&&d2>10000)return null
    const distant=d2>42*42
    if(hp>0&&distant&&Math.floor((t-dt)*8+i*.618)===Math.floor(t*8+i*.618))return null
    return distant?.125:dt
}
interface Ground {ground_path(values:Float32Array,radius:number,goal:Float32Array):Float32Array}
const samples=new Float32Array(13*13)
export function localDetour(raw:Ground,a:{x:number;z:number;yaw:number},ground:(x:number,z:number)=>number){
    let index=0
    for(let z=-3;z<=3;z+=.5)for(let x=-3;x<=3;x+=.5)samples[index++]=ground(a.x+x,a.z+z)
    const path=raw.ground_path(samples,3,new Float32Array([Math.round(-3*Math.sin(a.yaw)),Math.round(-3*Math.cos(a.yaw))]))
    for(let i=0;i<path.length;i+=3)if(path[i]||path[i+2])return Math.atan2(-path[i],-path[i+2])
    return a.yaw+1.85
}

export interface NpcProfile {
    faction:string
    hostile:string[]
    home:number
    cycle:number
    schedule:{from:number;task:'work'|'rest'|'trade'|'patrol';cells:number[]}[]
    memoryTicks:number
    range:number
    needs?:{name:string;interval:number;cell:number}[]
}
export interface MindState {
    tick:number
    cursor:number
    memory?:{cell:number;until:number}
    satisfied:Record<string,number>
}
export interface Perception {
    tick:number
    at:number
    seen?:{cell:number;faction:string}[]
    heard?:number
    allyWarning?:number
    cover?:number[]
    threatened?:boolean
    blocked?:ReadonlySet<number>
}

/** Navigation operates on cells. The host supplies verified line of sight, sounds and squad messages. */
export function decideNpc(nav:Navigation,profile:NpcProfile,input:Perception,prior?:MindState){
    const {at,tick,blocked}=input
    const {home,cycle,schedule,range,memoryTicks}=profile
    if(!Number.isSafeInteger(tick)||tick<(prior?.tick??0)||!Number.isSafeInteger(cycle)||cycle<=0||
        !Number.isSafeInteger(memoryTicks)||memoryTicks<0||!Number.isSafeInteger(tick+memoryTicks)||
        !Number.isFinite(range)||range<0||schedule.some((s,i)=>!s.cells.length||!Number.isInteger(s.from)||
        s.from<0||s.from>=cycle||i>0&&s.from<=schedule[i-1].from))throw Error('NPC_PROFILE')
    const state:MindState=prior?structuredClone(prior):{tick,cursor:0,satisfied:{}}
    state.tick=tick
    const [x,y,z]=nav.center(at)
    const distance=(cell:number)=>{
        const p=nav.center(cell)
        return Math.hypot(p[0]-x,p[1]-y,p[2]-z)
    }
    function nearest(cells:number[]){
        return cells.filter(c=>!blocked?.has(c)&&nav.route(at,c,blocked).length)
            .sort((a,b)=>distance(a)-distance(b)||a-b)[0] as number|undefined
    }
    const foe=nearest((input.seen??[]).filter(s=>s.faction!==profile.faction&&profile.hostile.includes(s.faction)).map(s=>s.cell))
    const contact=foe??input.heard??input.allyWarning
    if(contact!==undefined)state.memory={cell:contact,until:tick+memoryTicks}
    else if(state.memory&&state.memory.until<=tick)delete state.memory
    const cover=input.threatened?nearest(input.cover??[]):undefined
    const base={at,home,blocked}
    if(input.threatened||state.memory){
        const decision=planNpc(nav,{...base,home:cover??home,visibleEnemy:foe,heard:state.memory?.cell,retreat:input.threatened,attackRange:range})
        return {...decision,state,activity:cover!==undefined?'cover':decision.task,warning:foe}
    }
    for(const need of profile.needs??[]){
        if(!Number.isSafeInteger(need.interval)||need.interval<1||need.name in Object.prototype)throw Error('NPC_NEED')
        if(tick-(state.satisfied[need.name]??0)<need.interval)continue
        if(at===need.cell)state.satisfied[need.name]=tick
        return {...planNpc(nav,{...base,home:need.cell}),activity:need.name,state,warning:undefined}
    }
    const shift=schedule.filter(s=>s.from<=tick%cycle).at(-1)??schedule.at(-1)
    const result=planNpc(nav,{...base,home:shift?.cells[0]??home,cursor:state.cursor,patrol:shift?.task==='patrol'?shift.cells:[]})
    state.cursor=result.cursor
    return {...result,activity:shift?.task??'rest',state,warning:undefined}
}
