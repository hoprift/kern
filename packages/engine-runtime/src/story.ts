import type {GameDefinition} from './game-definition.ts'

export const ABILITY=1<<21
export const PROGRESSION_ACTION={ability:ABILITY,craft:1<<22,drink:1<<23,weapon:1<<24,armor:1<<25,buy:1<<26,sell:1<<27} as const
const inventory=['scrap','herbs','coins','tonics','weapon','armor','xp','level','defeated'] as const
export type Inventory=Record<typeof inventory[number],number>
export function inventoryStatus(data:Uint32Array):Inventory{
  return Object.fromEntries(inventory.map((name,i)=>[name,data[13+i]])) as Inventory
}
const profiles=['normal','passive','hunt','protect'] as const
const kinds=['global','local','item'] as const
const effects=['add','shield','power','heal','score'] as const
export interface Story {
  progression?:{sources:string[];price:number;levelXp:number}
  slots:{id:string;kind:typeof kinds[number];initial:number;max:number}[]
  stages:{title:string;night?:boolean;profile:typeof profiles[number];rules:StoryRule[]}[]
}
export interface StoryRule {
  id:string
  on?:string[]
  repeat?:boolean
  after?:number
  kills?:number
  abilityCooldown?:number
  when?:{slot:string;min?:number;max?:number}[]
  actions?:{op:typeof effects[number];slot?:string;value:number}[]
  end?:'next'|'win'|'lose'
}
function need(value:unknown,label:string):asserts value{
  if(!value)throw Error('Missionsregel · '+label)
}
function fields(o:object,keys:string){
  need(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.split(' ').includes(k)),'Unbekanntes Feld')
}
function integer(n:number,min=0,max=1000000){
  need(Number.isInteger(n)&&n>=min&&n<=max,'Zahl außerhalb des Bereichs')
  return n
}
function list<T>(values:T[],min=0,max=16){
  need(Array.isArray(values)&&values.length>=min&&values.length<=max,'Anzahl außerhalb des Bereichs')
  return values
}

// Compile once at setup. The fixed tick only sees bounded integer packets.
export function compileStory(g:GameDefinition,hz:number){
  const story=g.story
  if(!story)return new Uint32Array()
  fields(story,'slots stages progression')
  need(!g.kit||g.kit.mode==='action'||g.kit.mode==='trial','Unvereinbares Ausrüstungsprofil')
  const ids=g.objects.filter(o=>o.trigger).map(o=>o.id)
  need(ids.length&&!g.objects.some(o=>o.trigger?.end),'Abschluss in den Phasen definieren')
  const slots=list(story.slots),stages=list(story.stages,1)
  const words=[slots.length,stages.length]
  const names=new Set<string>()
  function unique(id:string){
    need(typeof id==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(id)&&!names.has(id),'Ungültige oder doppelte ID')
    names.add(id)
  }
  for(const s of slots){
    fields(s,'id kind initial max')
    unique(s.id)
    const max=integer(s.max,1)
    words.push(integer(kinds.indexOf(s.kind)),integer(s.initial,0,max),max)
  }
  function slot(id?:string){return integer(slots.findIndex(s=>s.id===id))}
  // Conservative ranges over all possible executions. Reject only proven dead ends.
  const ranges=slots.map(s=>({lo:s.initial,hi:s.initial}))
  let earliest=0
  for(const [index,stage] of stages.entries()){
    fields(stage,'title profile rules night')
    need(stage.night===undefined||typeof stage.night==='boolean','Ungültige Tageszeit')
    need(typeof stage.title==='string'&&stage.title.trim()&&stage.title.length<=100,'Phasentitel fehlt')
    const profile=integer(profiles.indexOf(stage.profile))
    if(profile>=2)need(g.combat&&g.kit?.mode==='action','Gegner und Aktionsprofil erforderlich')
    words.push(profile,list(stage.rules,1,32).length)
    const rules=list(stage.rules,1,32)
    let exit=Infinity
    for(const r of rules){
      fields(r,'id on after kills abilityCooldown when actions end repeat')
      unique(r.id)
      const mask=r.on===undefined?0:list(r.on,1,32).reduce((bits,id)=>bits|(1<<integer(ids.indexOf(id))),0)
      const after=integer(r.after??0,0,g.seconds)
      const cooldown=r.abilityCooldown===undefined?0:integer(r.abilityCooldown,1,3600)
      const kills=integer(r.kills??0)
      if(kills)need(g.kit&&g.combat,'Abschüsse benötigen Ausrüstung und Gegner')
      const end=r.end===undefined?0:integer(['next','win','lose'].indexOf(r.end))+1
      if(end===1)need(index+1<stages.length,'Letzte Phase hat keinen Nachfolger')
      if(end===1||end===2)exit=Math.min(exit,after)
      const tests=list(r.when??[]),actions=list(r.actions??[])
      need(actions.length||end,'Regel ohne Wirkung')
      need(r.repeat===undefined||typeof r.repeat==='boolean','Wiederholung ungültig')
      if(r.repeat)need(!end&&!cooldown&&(mask||after),'Wiederholung braucht Intervall oder Auslöser ohne Abschluss')
      words.push(mask,after*hz,kills,cooldown*hz,r.repeat?4:end,tests.length,actions.length)
      const seen=new Set<string>()
      for(const t of tests){
        fields(t,'slot min max')
        need(!seen.has(t.slot),'Bereich pro Slot nur einmal angeben')
        seen.add(t.slot)
        const id=slot(t.slot),min=integer(t.min??0)
        words.push(id,min,integer(t.max??slots[id].max,min,slots[id].max))
      }
      for(const a of actions){
        fields(a,'op slot value')
        const op=integer(effects.indexOf(a.op))
        need(op===0||a.slot===undefined,'Unerwarteter Slot')
        const timed=op===1||op===2
        const n=integer(a.value,op?1:-1000000,timed?3600:1000000)
        const id=op?0:slot(a.slot)
        if(!op)need(n!==0&&Math.abs(n)<=slots[id].max,'Unmögliche Bestandsänderung')
        words.push(op,id,timed?n*hz:n)
      }
    }
    for(const [i,s] of slots.entries()){
      if(s.kind==='local')ranges[i]={lo:s.initial,hi:s.initial}
    }
    const reachable=new Set<string>()
    for(let pass=0;pass<rules.length;pass++){
      const before=reachable.size
      for(const r of rules){
        if(reachable.has(r.id)||r.when?.some(t=>{
          const {lo,hi}=ranges[slot(t.slot)]
          return hi<(t.min??0)||lo>(t.max??Infinity)
        }))continue
        const next=ranges.map(v=>({...v}))
        for(const a of r.actions??[])if(a.op==='add'){
          const i=slot(a.slot)
          next[i].lo=Math.max(0,next[i].lo+a.value)
          next[i].hi=Math.min(slots[i].max,next[i].hi+a.value)
        }
        if(next.some(v=>v.lo>v.hi))continue
        reachable.add(r.id)
        if(r.end==='win'||r.end==='lose')continue
        for(const [i,v] of next.entries()){
          const range=ranges[i]
          if(v.lo<range.lo)range.lo=r.repeat||r.abilityCooldown?0:v.lo
          if(v.hi>range.hi)range.hi=r.repeat||r.abilityCooldown?slots[i].max:v.hi
        }
      }
      if(before===reachable.size)break
    }
    need(rules.some(r=>reachable.has(r.id)&&r.end===(index+1<stages.length?'next':'win')),'Bestände erlauben keinen Phasenabschluss')
    earliest+=exit
    need(earliest<=g.seconds,'Kein erreichbarer Phasenabschluss im Zeitlimit')
    if(index+1<stages.length)need(stage.rules.some(r=>r.end==='next'),'Folgephase unerreichbar')
  }
  if(story.progression!==undefined){
    const p=story.progression
    fields(p,'sources price levelXp')
    need(slots.length<=6&&slots.every(s=>!inventory.some(key=>s.id===key)),'Sechs freie Slots neben dem Inventar')
    need(!stages.some(s=>s.rules.some(r=>r.abilityCooldown!==undefined)),'Fähigkeitstaste bereits vergeben')
    const mask=list(p.sources,0,32).reduce((bits,id)=>bits|(1<<integer(ids.indexOf(id))),0)
    need(new Set(p.sources).size===p.sources.length&&(mask||g.combat&&g.kit),'Eindeutige Beutequellen erforderlich')
    words.push(187,hz,mask,integer(p.price,1,6),integer(p.levelXp,5,30))
  }
  return Uint32Array.from(words)
}
export function storyStatus(data:Uint32Array,story:Story){
  const stage=data[0]
  const bag=story.progression?inventoryStatus(data):undefined
  return {stage,title:story.stages[stage].title,profile:story.stages[stage].profile,elapsed:data[1],
    shield:data[2],power:data[3],cooldown:data[4],activated:data[5],completed:data[6],
    inventory:bag,values:Object.assign(Object.fromEntries(story.slots.map((s,i)=>[s.id,data[7+i]])),bag??{}) as Record<string,number>}
}
