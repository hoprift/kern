import {climateAt,stepHabitat,stepLife,newLife,type ClimatePlan,type Habitat,type LifeState} from './living.ts'
import {createReplicaHost,type ReplicaState} from './replication.ts'
import type {FormaMarker} from './forma/package.ts'
import {materialReaction} from './material-reactions.ts'
import {resolveLoads,type StructuralPart} from './loads.ts'

type Point=[number,number,number]
export interface WorldParts {
    door?:{locked:boolean;key?:string}
    interaction?:{range:number}
    health?:{max:number}
    flammable?:{ignitionTemperature:number;damagePerSecond?:number}
    material?:{type:string}
    network?:{replicated:boolean}
    life?:Partial<LifeState>
    habitat?:Habitat
    structure?:Omit<StructuralPart,'id'|'integrity'>
}
export interface WorldObject {id:string;position:Point;components:WorldParts}
export interface RegionPlan {id:string;revision:number;hz:number;climate:ClimatePlan;objects:WorldObject[]}
export interface ObjectState {
    health?:number;locked?:boolean;open?:boolean;burning?:boolean;life?:LifeState;habitat?:Habitat
}
export interface RegionSave {version:1;id:string;revision:number;tick:number;objects:Record<string,ObjectState>}
export interface RegionEvent {tick:number;id:string;type:'opened'|'closed'|'destroyed'|'ignited'|'extinguished'|'damaged'|'treated';reaction?:ReturnType<typeof materialReaction>}
export const worldParts=['health','interaction','door','material','flammable','network','life','habitat','structure'] as const
const validId=(id:string)=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(id)&&!Object.hasOwn(Object.prototype,id)
const positive=(v:number)=>Number.isFinite(v)&&v>0
const point=(p:Point)=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)
export function bindWorldObjects(markers:readonly Pick<FormaMarker,'position'|'id'>[],bindings:Record<string,WorldParts>):WorldObject[]{
    const byId=new Map(markers.map(m=>[m.id,m.position]))
    if(byId.size!==markers.length)throw Error('Duplicate marker')
    return Object.entries(bindings).map(([id,components])=>{
        const p=byId.get(id)
        if(!p)throw Error('Unknown marker '+id)
        return {id,position:[p[0],p[1],p[2]],components:structuredClone(components)}
    })
}
export function createRegion(input:RegionPlan,save?:RegionSave){
    const {id,revision,hz,climate,objects}=structuredClone(input)
    let tick=save?.tick??0
    if(!validId(id)||!Number.isSafeInteger(revision)||revision<1||![30,60,120,240].includes(hz)||
        (save&&(save.id!==id||save.version!==1||save.revision!==revision||Object.keys(save.objects).length!==objects.length)))
        throw Error('Region revision')
    climateAt(climate,tick)
    const rows=new Map<string,{def:WorldObject;s:ObjectState}>()
    for(const def of objects){
        const c=def.components
        if(!validId(def.id)||rows.has(def.id)||!point(def.position)||!c||typeof c!=='object'||Array.isArray(c)||
            Object.entries(c).some(([k,v])=>!worldParts.some(name=>name===k)||!v||typeof v!=='object'||Array.isArray(v))||
            c.network&&typeof c.network.replicated!=='boolean'||c.material&&typeof c.material.type!=='string'||
            c.health&&!positive(c.health.max)||c.door&&(!c.interaction||typeof c.door.locked!=='boolean'||c.door.locked&&!c.door.key)||
            c.interaction&&!positive(c.interaction.range)||c.life&&c.health||c.structure&&!c.health||
            c.flammable&&(!c.health||!positive(c.flammable.ignitionTemperature)||!positive(c.flammable.damagePerSecond??1)))
            throw Error('Invalid components '+def.id)
        const initial:ObjectState={}
        if(c.door)Object.assign(initial,{locked:c.door.locked,open:false})
        if(c.health)initial.health=c.health.max
        if(c.flammable)initial.burning=false
        if(c.life)initial.life={...newLife(),...c.life}
        if(c.habitat)initial.habitat=c.habitat
        const s=save?structuredClone(save.objects[def.id]):initial
        if(!s||Object.keys(s).sort().join()!==Object.keys(initial).sort().join()||
            c.health&&(!Number.isFinite(s.health)||s.health!<0||s.health!>c.health.max)||
            c.door&&(typeof s.open!=='boolean'||typeof s.locked!=='boolean'||s.locked&&s.open)||
            c.flammable&&typeof s.burning!=='boolean')throw Error('Invalid region state')
        if(c.life){
            const values=s.life!
            if(Object.keys(values).length!==Object.keys(newLife()).length||Object.entries(values).some(([k,v])=>k!=='bodyTemperature'&&(v<0||v>100)))
                throw Error('Life bounds')
            stepLife(values,0)
        }
        if(c.habitat){
            if(Object.keys(s.habitat!).length!==4||Object.values(s.habitat!).some(v=>v>100))throw Error('Habitat bounds')
            stepHabitat(s.habitat!,climateAt(climate,tick),0)
        }
        if(s.health===0&&s.burning)throw Error('Destroyed object on fire')
        rows.set(def.id,{def,s})
    }
    const events:RegionEvent[]=[]
    function emit(id:string,type:RegionEvent['type']){
        const material=row(id).def.components.material
        const event:RegionEvent={id,tick,type}
        if(material&&(type==='damaged'||type==='destroyed'))
            event.reaction=materialReaction(material.type,type==='damaged'?'impact':'break')
        events.push(event)
    }
    function row(key:string){
        const r=rows.get(key)
        if(!r)throw Error('Missing object '+key)
        return r
    }
    const structures=[...rows.values()].filter(r=>r.def.components.structure)
    function settle(){
        if(!structures.length)return
        const loads=resolveLoads(structures.map(({def,s})=>({...def.components.structure!,id:def.id,
            integrity:s.health!/def.components.health!.max})))
        for(const key of loads.failed){
            const {s}=row(key)
            if(!s.health)continue
            s.health=0
            if(s.burning)s.burning=false
            emit(key,'destroyed')
        }
    }
    settle()
    function use(key:string,from:Point,keys:readonly string[]){
        const {def,s}=row(key),c=def.components
        if(!c.door||s.health===0||!point(from)||Math.hypot(...from.map((x,i)=>x-def.position[i]))>c.interaction!.range||
            s.locked&&!keys.includes(c.door.key!))return false
        s.locked=false
        s.open=!s.open
        emit(key,s.open?'opened':'closed')
        return true
    }
    function damage(key:string,amount:number){
        const {s}=row(key)
        if(!positive(amount)||!(s.life?.health??s.health))return false
        const target=s.life??s
        target.health=Math.max(0,target.health!-amount)
        if(s.life)s.life.wound=Math.min(100,s.life.wound+amount)
        if(!target.health&&s.burning)s.burning=false
        emit(key,target.health?'damaged':'destroyed')
        if(row(key).def.components.structure)settle()
        return true
    }
    function heat(key:string,temperature:number){
        const {s,def}=row(key),fire=def.components.flammable
        if(!fire||!s.health||s.burning||!Number.isFinite(temperature)||temperature<fire.ignitionTemperature)return false
        s.burning=true
        emit(key,'ignited')
        return true
    }
    function treat(key:string,kind:'wound'|'illness'|'hunger'|'thirst',amount:number){
        const {life}=row(key).s
        if(!life?.health||!positive(amount)||!['wound','illness','hunger','thirst'].includes(kind))return false
        life[kind]=Math.min(100,Math.max(0,life[kind]+(kind==='hunger'||kind==='thirst'?amount:-amount)))
        emit(key,'treated')
        return true
    }
    function advance(to:number){
        if(!Number.isSafeInteger(to)||to<tick||to-tick>100000)throw Error('Region tick')
        while(tick<to){
            tick++
            let changed=false
            for(const [key,{def,s}] of rows){
                if(!s.life&&!s.habitat&&!s.burning)continue
                const c=climateAt(climate,tick,def.position[0],def.position[2])
                if(s.burning){
                    if(c.rain>.8){s.burning=false;emit(key,'extinguished')}
                    else {
                        s.health=Math.max(0,s.health!-(def.components.flammable!.damagePerSecond??1)/hz)
                        if(def.components.structure)changed=true
                        if(!s.health){s.burning=false;emit(key,'destroyed')}
                    }
                }
                if(s.life?.health){
                    s.life=stepLife(s.life,1/hz,c.temperature,0,c.rain>.5)
                    if(!s.life.health)emit(key,'destroyed')
                }
                if(s.habitat)s.habitat=stepHabitat(s.habitat,c,1/hz)
            }
            if(changed)settle()
        }
    }
    function snapshot():RegionSave{
        return {version:1,id,revision,tick,objects:Object.fromEntries([...rows].map(([k,r])=>[k,structuredClone(r.s)]))}
    }
    function replicas():ReplicaState{
        const result:ReplicaState={}
        for(const [key,{s,def}] of rows)if(def.components.network?.replicated){
            result[key]={position:[...def.position],attributes:{...s.life,...s.habitat,
                ...s.health===undefined?{}:{health:s.health},open:Number(!!s.open),locked:Number(!!s.locked),burning:Number(!!s.burning)}}
        }
        return result
    }
    return {use,heat,damage,treat,advance,snapshot,replicas,drain:()=>events.splice(0),
        climateAtObject:(key:string)=>{const p=row(key).def.position;return climateAt(climate,tick,p[0],p[2])},
        blocks:(key:string)=>{const {s,def}=row(key);return (s.open===false||s.open===undefined&&!!def.components.structure)&&s.health!==0},
        createPublisher:(stream:string)=>createReplicaHost(stream,{attributes:regionFields})}
}
export const regionFields=[...Object.keys(newLife()),'water','plants','grazers','predators','open','locked','burning']

// Storage and pins belong to the authoritative host. Sleeping regions catch up on demand.
export function createRegionStore(read:(id:string)=>RegionSave|undefined,write:(save:RegionSave)=>void){
    const active=new Map<string,ReturnType<typeof createRegion>>()
    function load(plan:RegionPlan,tick:number){
        if(active.has(plan.id))throw Error('Region already loaded')
        const save=read(plan.id)
        const region=createRegion(plan,save)
        let at=save?.tick??0
        if(!Number.isSafeInteger(tick)||tick<at||tick-at>1000000)throw Error('Invalid wake tick')
        while(at<tick){
            at=Math.min(at+10000,tick)
            region.advance(at)
        }
        active.set(plan.id,region)
        return region
    }
    function unload(id:string){
        const r=active.get(id)
        if(!r)throw Error('Region not loaded')
        write(r.snapshot())
        active.delete(id)
    }
    return {load,unload,loaded:()=>[...active.keys()]}
}

type RegionAction={tick:number;id:string}&(
    |{verb:'use';from:Point;keys?:string[]}
    |{verb:'damage'|'heat';amount:number}
    |{verb:'treat';kind:'wound'|'illness'|'hunger'|'thirst';amount:number})
export interface RegionTrial {plan:RegionPlan;save?:RegionSave;until:number;actions?:RegionAction[]}
export function simulateRegion({plan,save,until,actions=[]}:RegionTrial){
    const start=save?.tick??0
    if(!Number.isSafeInteger(until)||until<start||until-start>100000||
        plan.objects.length>64||(until-start)*plan.objects.length>1000000||
        !Array.isArray(actions)||actions.length>128)throw Error('Region trial limits')
    const r=createRegion(plan,save)
    const results=actions.map(a=>{
        if(a.tick>until)throw Error('Action after end')
        r.advance(a.tick)
        switch(a.verb){
            case 'use':
                if(!point(a.from)||a.keys!==undefined&&(!Array.isArray(a.keys)||a.keys.some(k=>typeof k!=='string')))
                    throw Error('Invalid interaction')
                return r.use(a.id,a.from,a.keys??[])
            case 'heat':return r.heat(a.id,a.amount)
            case 'damage':return r.damage(a.id,a.amount)
            case 'treat':return r.treat(a.id,a.kind,a.amount)
            default:throw Error('Unknown action')
        }
    })
    r.advance(until)
    return {results,events:r.drain(),save:r.snapshot(),replicas:r.replicas(),
        climate:climateAt(plan.climate,until)}
}
