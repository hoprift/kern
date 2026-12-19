import type {GameDefinition} from './game-definition.ts'

export interface Awareness {yaw:number;fov:number;hearing:number;group:number}
export interface NPC {
  id:string
  at:string
  faction:'neutral'|'ally'
  join?:string
  health:number
  speed:number
}
export interface Squad {people:NPC[];exit?:string}

function check(ok:unknown,msg:string):asserts ok{
  if(!ok)throw Error('NPC · '+msg)
}
function fields(value:object,allowed:string){
  check(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.split(' ').includes(k)),'Unbekanntes Feld')
}
export function npcPacket(g:GameDefinition){
  const enemies=g.combat?.enemies??[]
  if(!g.squad&&!enemies.some(e=>e.awareness!==undefined))return
  const rules=g.objects.filter(o=>o.trigger)
  const index=(id:string)=>rules.findIndex(o=>o.id===id)
  const names=new Set([...g.objects,...enemies].map(o=>o.id))
  const squad=g.squad??{people:[]}
  fields(squad,'people exit')
  check(g.player.controller==='character'&&Array.isArray(squad.people)&&squad.people.length<=12&&(!g.squad||squad.people.length),'1 bis 12 Personen und Figur erforderlich')
  if(squad.exit!==undefined){
    const exit=squad.exit,trigger=rules[index(exit)]?.trigger
    const checkpoint=g.story&&trigger?.on==='use'&&g.story.stages.some(stage=>stage.rules.some(r=>r.on?.includes(exit)))
    check(checkpoint||trigger?.end==='win'&&rules.filter(o=>o.trigger?.end==='win').length===1,'Eindeutiger Ausgang erforderlich')
    check(!g.kit||g.kit.mode==='action'||g.kit.mode==='trial','Unvereinbarer Endmodus')
  }
  const people=Uint32Array.from(squad.people.flatMap(n=>{
    fields(n,'id at faction join health speed')
    check(typeof n.id==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(n.id)&&!names.has(n.id),'Ungültige oder doppelte ID')
    names.add(n.id)
    check(index(n.at)>=0&&Number.isInteger(n.health)&&n.health>=1&&n.health<=1000000&&Number.isFinite(n.speed)&&n.speed>=.1&&n.speed<=12,'Startpunkt, Leben oder Tempo ungültig')
    check(n.faction==='neutral'||n.faction==='ally','Fraktion unbekannt')
    if(n.join!==undefined)check(n.faction==='neutral'&&index(n.join)>=0&&!rules[index(n.join)].trigger?.end,'Ungültiger Beitritt')
    if(squad.exit)check(n.faction==='ally'||n.join,'Neutrale Person benötigt Beitritt')
    return [index(n.at),n.faction==='ally'?0:n.join?1+index(n.join):0xffffffff,Math.round(n.speed*1000),n.health]
  }))
  const senses=Float32Array.from(enemies.flatMap(e=>{
    const a=e.awareness===undefined?{yaw:0,fov:360,hearing:0,group:0}:e.awareness
    fields(a,'yaw fov hearing group')
    check(Number.isFinite(a.yaw)&&Number.isFinite(a.fov)&&a.fov>=1&&a.fov<=360&&Number.isFinite(a.hearing)&&a.hearing>=0&&a.hearing<=60&&Number.isInteger(a.group)&&a.group>=0&&a.group<=255,'Wahrnehmung ungültig')
    return [a.yaw,a.fov,a.hearing,a.group]
  }))
  return {exit:squad.exit?index(squad.exit)+1:0,people,senses}
}
const modes=['wait','follow','flee','cover','safe','down'] as const
const cues=['none','seen','heard','alerted'] as const
export function npcBuffer(g:GameDefinition){
  if(g.squad||g.combat?.enemies.some(e=>e.awareness))return new Float32Array(8*(g.squad?.people.length??0)+3*(g.combat?.enemies.length??0))
}
export function npcStatus(g:GameDefinition,data:Float32Array){
  const people=(g.squad?.people??[]).map((npc,i)=>{
    const at=i*8
    return {id:npc.id,x:data[at],y:data[at+1],z:data[at+2],yaw:data[at+3],speed:data[at+4],health:data[at+5],
      mode:modes[data[at+6]],faction:data[at+7]?'ally' as const:'neutral' as const}
  })
  const guards=(g.combat?.enemies??[]).map((enemy,i)=>{
    const at=people.length*8+i*3
    return {id:enemy.id,faction:'hostile' as const,yaw:Math.atan2(data[at],data[at+1]),cue:cues[data[at+2]]}
  })
  return {people,guards}
}
export type NPCState=ReturnType<typeof npcStatus>
