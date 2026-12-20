import {createComponents} from './components.ts'
import {createTerrainTraversal,createHarvestTools} from './terrain-traversal.ts'
import {createRaceAction} from './race-action.ts'
import {createShooterTools} from './shooter-tools.ts'
import {createMissions} from './missions.ts'
import {decideNpc} from './npc-mind.ts'
import {createBuildingTools} from './building.ts'

type V3=[number,number,number]
type Switchable='door'|'lift'|'switch'|'trap'
type Device=(
    | {kind:Switchable,requires?:string[],active?:boolean}
    | {kind:'rope'|'teleport'|'trampoline',vector:V3}
    | {kind:'destructible',health:number}
    | {kind:'mount'|'companion'|'grabbable'|'ball'}
) & {position:V3,range:number}
interface DeviceState {position:V3,active:boolean,health?:number,owner?:string,burning?:boolean}
export interface DeviceSave {id:string,tick:number,devices:Record<string,DeviceState>}
export interface DeviceAction {
    actor:string
    position:V3
    target:string
    verb:'use'|'release'|'throw'|'strike'|'repair'|'ignite'|'extinguish'|'kick'
    impulse?:V3
    amount?:number
}
function valid(value:unknown):asserts value {if(!value)throw Error('invalid_device_action')}
const vector=(v:V3)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const safe=(s:string)=>typeof s==='string'&&s.length>0&&!(s in Object.prototype)

/** Discrete host-side rules. Send impulses and destinations to the authoritative
 * physics session, then pass the updated positions back on subsequent actions. */
export function createDevices(id:string,layout:Record<string,Device>,save?:DeviceSave){
    valid(safe(id))
    const defs=structuredClone(layout)
    const keys=Object.keys(defs)
    const devices:Record<string,DeviceState>={}
    let tick=0
    if(save){
        valid(save.id===id&&Object.keys(save.devices).length===keys.length&&Number.isSafeInteger(save.tick)&&save.tick>=0)
        tick=save.tick
    }
    for(const key of keys){
        const d=defs[key]
        valid(safe(key)&&vector(d.position)&&Number.isFinite(d.range)&&d.range>=0)
        if('requires' in d)d.requires?.forEach(k=>valid(safe(k)&&defs[k]?.kind==='switch'&&key!==k))
        if('vector' in d)valid(vector(d.vector))
        if(d.kind==='destructible')valid(Number.isSafeInteger(d.health)&&d.health>0)
        const state:DeviceState=save?structuredClone(save.devices[key]):{
            position:[...d.position],active:'active' in d?!!d.active:false,...(d.kind==='destructible'?{health:d.health}:{})
        }
        valid(state&&vector(state.position)&&typeof state.active==='boolean'&&(state.owner===undefined||safe(state.owner)))
        if(d.kind==='destructible')valid(Number.isSafeInteger(state.health)&&state.health!>=0&&state.health!<=d.health)
        devices[key]=state
    }
    function dispatch(input:DeviceAction){
        const {target,actor,position,verb,impulse,amount}=input
        valid(safe(target)&&safe(actor)&&vector(position))
        const d=defs[target],s=devices[target]
        valid(d&&s)
        const own=s.owner===actor
        const dist=Math.hypot(...position.map((x,i)=>x-s.position[i]))
        valid(own||dist<=d.range)
        const event={actor,target,verb,tick}
        if(d.kind==='destructible'){
            if(verb==='strike'||verb==='repair'){
                valid(amount!==undefined&&Number.isSafeInteger(amount)&&amount>0)
                s.health=Math.max(0,Math.min(d.health,s.health!+(verb==='repair'?amount:-amount)))
                if(!s.health)delete s.burning
            }else{
                valid(verb==='ignite'&&s.health!>0||verb==='extinguish')
                if(verb==='ignite')s.burning=true
                else delete s.burning
            }
            return {...event,health:s.health,destroyed:s.health===0}
        }
        if(verb==='kick'||verb==='throw'){
            valid(impulse&&vector(impulse))
            valid(verb==='kick'?d.kind==='ball':d.kind==='grabbable'&&own)
            delete s.owner
            return {...event,impulse:[...impulse]}
        }
        if(verb==='release'){
            valid(own)
            delete s.owner
            return event
        }
        valid(verb==='use')
        switch(d.kind){
            case 'door':case 'lift':case 'switch':case 'trap':
                valid(d.requires?.every(k=>devices[k].active)??true)
                s.active=!s.active
                return {...event,active:s.active}
            case 'teleport':return {...event,destination:[...d.vector]}
            case 'trampoline':return {...event,impulse:[...d.vector]}
            case 'rope':case 'mount':case 'grabbable':case 'companion':
                valid(!s.owner)
                s.owner=actor
                return {...event,attached:true,...(d.kind==='rope'?{anchor:[...d.vector]}:{})}
            default:throw Error('invalid_device_action')
        }
    }
    return {
        dispatch,
        advance(to:number){
            valid(Number.isSafeInteger(to)&&to>=tick)
            const destroyed:string[]=[]
            for(const k of keys){
                const s=devices[k]
                if(!s.burning)continue
                s.health=Math.max(0,s.health!-(to-tick))
                if(!s.health){delete s.burning;destroyed.push(k)}
            }
            tick=to
            return destroyed
        },
        move(target:string,position:V3){
            valid(safe(target)&&defs[target]&&vector(position))
            devices[target].position=[...position]
        },
        save:():DeviceSave=>({id,tick,devices:structuredClone(devices)})
    }
}

export function growCrop(input:{
    water?:number,growth?:number,dt:number,growthTime:number,greenhouse?:boolean,
    irrigated?:boolean,wet?:boolean,frozen?:boolean,home?:boolean
}){
    const {growthTime,greenhouse,dt}=input
    let water=input.wet||input.irrigated?65:input.water??0
    let growth=input.growth??0
    valid([growthTime,dt,water,growth].every(x=>Number.isFinite(x)&&x>=0)&&growthTime>0)
    if(water>0&&(greenhouse||!input.frozen)){
        const seconds=Math.min(dt,water)
        const rate=(greenhouse?1.5:1)*(input.home?1.25:1)
        growth=Math.min(growthTime,growth+seconds*rate)
        water-=seconds
    }
    return {water,growth,progress:growth/growthTime}
}

/** Reuse the inventory transaction for every step. A rejected chain leaves the
 * source save intact. The caller adopts the returned save on success. */
export function produceChain(definition:Parameters<typeof createComponents>[0],
    save:ReturnType<ReturnType<typeof createComponents>['save']>,actor:string,
    steps:readonly {recipe:string,batches?:number,station?:string}[]){
    const session=createComponents(definition,save)
    for(const step of steps)session.dispatch({...step,type:'craft',actor})
    return session.save()
}

const features={createComponents,createTerrainTraversal,createHarvestTools,createRaceAction,
    createShooterTools,createMissions,decideNpc,createBuildingTools,createDevices,growCrop,produceChain}
export const genreMechanics={
    driving:['createRaceAction'], shooter:['createShooterTools','createComponents'],
    survival:['createTerrainTraversal','createHarvestTools','growCrop','createBuildingTools'],
    rpg:['createMissions','createComponents'], strategy:['decideNpc','createBuildingTools'],
    tycoon:['produceChain','growCrop'], platformer:['createTerrainTraversal','createDevices'],
    puzzle:['createDevices','createMissions'], sports:['createDevices'], adventure:['createMissions','decideNpc','createDevices']
} as const satisfies Record<string,readonly (keyof typeof features)[]>
export function mechanicsFor<G extends keyof typeof genreMechanics>(...genres:G[]){
    const selected=new Set<keyof typeof features>()
    for(const genre of genres){
        valid(Object.hasOwn(genreMechanics,genre))
        for(const feature of genreMechanics[genre])selected.add(feature)
    }
    return Object.freeze(Object.fromEntries([...selected].map(key=>[key,features[key]]))) as
        Readonly<Pick<typeof features,typeof genreMechanics[G][number]>>
}
