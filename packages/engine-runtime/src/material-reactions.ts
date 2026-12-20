import { MATERIALS, isMaterial } from './materials.ts'
import { surfaceEffect } from './feedback.ts'

type MaterialEvent='step'|'impact'|'slide'|'break'|'land'
interface ReactionProfile {
    friction:number
    rollingResistance:number
    restitution:number
    pitch:number
    gain:number
    count:number
    colors:number[]
    rim?:number
    kind:string
    cues?:Partial<Record<MaterialEvent,string>>
}
type Overrides=Record<string,Partial<ReactionProfile>>

const materials:Overrides={
    wood:{colors:[0x945123,0xb36a31,0xffcb82],count:12,rim:0xe9a960,kind:'chips'},
    concrete:{colors:[0x877967,0xd7ccbb,0xfff0d7],count:11,rim:0xd9cdb7,friction:.91},
    metal:{colors:[0xff6023,0xffb226,0xfffbbe],count:15,rim:0xceefff,kind:'sparks'},
    snow:{colors:[0xbedef9,0xe5f9ff,0xffffff],count:10,rim:0xb1cfef,friction:.42,restitution:.05},
    shield:{colors:[0x009ded,0x24f5ff,0xd0ffff],count:30,kind:'sparks',restitution:.7},
    glass:{colors:[0xcaffff,0x75b4cc],kind:'shards',friction:.32,restitution:.42,pitch:1.55},
    stone:{colors:[0xb6afa4,0x88847d],kind:'debris',friction:.87},
    grass:{colors:[0x68a848,0x94b750],kind:'leaves'},
    water:{colors:[0x87ceeb,0xe6fcff],kind:'splash',restitution:0,friction:.15},
    wet_asphalt:{kind:'splash'},ice:{kind:'shards'},
    rubber:{colors:[0x282834],friction:1.12,restitution:.8,pitch:.6},
}
const aliases=new Map([['wet','wet_asphalt'],['steel_dark','metal'],['parquet','wood'],['dry_grass','grass']])
const events={step:.25,impact:1,slide:.4,break:1.5,land:.65}

export function createMaterialReactions(overrides:Overrides={}){
    const custom=new Map(Object.entries(overrides).map(([id,p])=>[id,{...p,...(p.colors&&{colors:[...p.colors]}),...(p.cues&&{cues:{...p.cues}})}]))
    const cache=new Map<string,ReactionProfile>()
    return (id:string,event:MaterialEvent,strength=1)=>{
        if(!Object.hasOwn(events,event)||!Number.isFinite(strength)||strength<0)throw Error('Invalid reaction')
        const canonical=aliases.get(id)??id
        const material=custom.has(id)?id:custom.has(canonical)||isMaterial(canonical)||Object.hasOwn(materials,canonical)?canonical:'concrete'
        const surface=surfaceEffect(canonical==='wet_asphalt'?'wet':canonical)
        let profile=cache.get(material)
        if(!profile){
            const base=isMaterial(canonical)?MATERIALS[canonical]:undefined
            profile={
                friction:base?.friction??.9,rollingResistance:base?.rollingResistance??.02,
                restitution:base?.restitution??.2,pitch:base?.pitch??1,gain:1,
                count:surface.count,colors:[surface.color],kind:'dust',
                ...Object.hasOwn(materials,canonical)?materials[canonical]:{},...custom.get(material)
            }
            const {friction,rollingResistance,restitution,pitch,gain,count,colors}=profile
            if(![friction,rollingResistance,restitution,pitch,gain,count].every(n=>Number.isFinite(n)&&n>=0)||
                restitution>1||!Number.isInteger(count)||!Array.isArray(colors)||!colors.length||
                !colors.every(c=>Number.isInteger(c)&&c>=0&&c<=0xffffff))throw Error('Invalid reaction profile')
            cache.set(material,profile)
        }
        const {pitch,friction,rollingResistance,restitution,gain,kind,colors,rim}=profile
        const amount=events[event]*strength
        return {material,event,strength,surface,physics:{friction,rollingResistance,restitution},
            audio:{cue:profile.cues?.[event]??material+'.'+event,pitch,gain:Math.min(1,gain*amount)},
            vfx:{kind,colors:colors.slice(),rim,count:Math.min(512,Math.round(amount*profile.count))}}
    }
}
export const materialReaction=createMaterialReactions()

interface RoadSource {
    wrap(d:number):number
    dirt(d:number):boolean
    inSector(d:number):boolean
    limits(d:number,x:number):readonly number[]
    banking(d:number):number
    patchAt(d:number):{x:number,width:number}|null|undefined
    layout:{surface:string,grip:number}
    course:{id:string,zone:number}
}
interface RoadWater {
    beach(d:number,x:number):boolean
    submerged(d:number,x:number,time:number):boolean
}
export function createRoadSampler(route:RoadSource,{beach,submerged}:RoadWater){
 const {wrap,dirt,patchAt,limits,inSector,banking}=route
function gripFactor(d:number){
 const {layout,course}=route
 if(dirt(d))return layout.grip
 if(!inSector(d))return 1
 return course.zone===1?.79:course.zone===9?.87:1
}

// Sample both wheel tracks. Patches and the waterline can catch just one side.
function roadContact(d:number,x:number,time:number){
 const {layout,course}=route
 const patch=patchAt(d),base=gripFactor(d)
 const a=wrap(d)
 const flood=course.id==='atlantis'&&a>457&&a<586?.5+.5*Math.sin(time*.36):0
 function track(at:number){
  const sand=beach(d,at),wet=sand&&submerged(d,at,time)
  const loose=patch&&Math.abs(at-patch.x)<patch.width
  const drag=wet?18:sand?3:dirt(d)&&['SAND','DÜNEN','STRAND'].includes(layout.surface)?2:0
  return {grip:base*(1-.28*flood)*(loose?.7:1)*(wet?.62:sand?.84:1),drag:drag+4*flood+(loose?6:0)}
 }
 const left=track(x-.88),right=track(x+.88)
 const [min,max]=limits(d,x)
 const stripe=course.zone===8||course.zone===6?.19:3.17
 const paint=!inSector(d)&&!dirt(d)&&(stripe<1||d%13<4.1)&&Math.abs(Math.abs(x)-stripe)<.12
 const curb=Math.min(x-min,max-x)<.48
 return {grip:(left.grip+right.grip)*.5,pull:(right.drag-left.drag)*.12-9.81*Math.sin(banking(d)),
  drag:(left.drag+right.drag)*.5,paint,curb,ice:course.zone===1&&base<1}
}

 return {gripFactor,roadContact}
}

// Presentation only. Race time stops on pause, replay time advances separately.
export function createTrackReaction(play:(gain:number)=>void){
 let at=-Infinity,lastSound=-Infinity,previousRank:number|undefined,lap=-1
 const state={age:Infinity,strength:0,label:'',color:''}
 function react(time:number,strength:number,label='',color=''){
  if(time-at<.65&&strength<state.strength)return
  at=time
  Object.assign(state,{strength,label,color})
 }
 return {
  react,
  reset(){at=lastSound=-Infinity;previousRank=undefined;lap=-1},
  frame(time:number,rank:number,distance:number,length:number,stands:boolean,reduced:boolean){
   const current=Math.floor(distance/length),d=distance-current*length
   if(previousRank!==undefined&&previousRank>rank&&time>1)react(time,.68)
   previousRank=rank
   if(stands&&d>=15&&d<125&&current>lap){
    lap=current
    react(time,.52)
   }
   const age=time-at
   if(stands&&d<145&&age>=0&&age<1.6&&time-lastSound>2.4){
    play(.28+.38*state.strength)
    lastSound=time
   }
   state.age=reduced?Infinity:age
   return state
  }
 }
}
