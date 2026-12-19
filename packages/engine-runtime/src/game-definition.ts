import {checkExperience,type Experience} from './experience.ts'
import {npcPacket,type Squad,type Awareness} from './npcs.ts'
import {validPresentation,type Presentation} from './presentation.ts'
import {compileStory,type Story} from './story.ts'
import type {TrackLayout} from './track.ts'

type Vec=[number,number,number]
export interface Trigger {
  on:'enter'|'use'|'exit'
  once?:boolean
  requires?:string[]
  anyOf?:string[]
  minHealth?:number
  minScore?:number
  cost?:number
  health?:number
  points?:number
  grant?:number
  hideProp?:string
  showProp?:string
  open?:string
  respawn?:boolean
  end?:'win'|'lose'
}
export interface GameObject {
  id:string
  kind:'gate'|'pickup'|'switch'|'hazard'|'finish'|'wall'|'door'
  center?:Vec
  marker?:string
  prop?:string
  half:Vec
  trigger?:Trigger
}
export interface Weapon {range:number; damage:number; cooldownMs:number}
export interface Enemy extends Weapon {
  awareness?:Awareness
  id:string
  spawnMarker?:string
  patrolMarker?:string
  spawn:[number,number]
  patrol?:[number,number]
  speed:number
  sight:number
  health:number
  windupMs:number
  reward:number
}
export interface Combat {weapon:Weapon; clear:boolean; enemies:Enemy[]}
export const kitModes=['action','survival','defense','stealth','waves','trial'] as const
export interface Kit {
  mode:typeof kitModes[number]
  waves:number
  ammo:number
  meds:number
  boosts:number
  doubleJump:boolean
}
export interface GameDefinition {
  experience?:Experience
  squad?:Squad
  story?:Story
  presentation?:Presentation
  kit?:Kit
  combat?:Combat
  version:1
  title:string
  objective:string
  world:string
  seconds:number
  resource:string
  player:{controller:'vehicle'|'character';health:number;camera:'vehicle.chase'|'third-person'|'top';spawn?:Vec}
  objects:GameObject[]
}

function expect(ok:unknown,path:string,hint:string):asserts ok {
  if(!ok) throw Error(path+' · '+hint)
}
function fields(v:unknown,keys:string,path:string) {
  expect(v && typeof v==='object' && !Array.isArray(v),path,'Objekt erwartet')
  for(const key of Object.keys(v)) expect(keys.split(' ').includes(key),path+'.'+key,'Unbekanntes Feld')
}
function label(v:unknown,path:string,max=80) {
  expect(typeof v==='string' && v.trim() && v.length<=max,path,'Text mit 1 bis '+max+' Zeichen erwartet')
}
function number(v:unknown,path:string,min=0,max=1000000) {
  expect(typeof v==='number' && Number.isInteger(v) && v>=min && v<=max,path,'Ganze Zahl von '+min+' bis '+max+' erwartet')
}
function vector(v:unknown,path:string,half=false) {
  expect(Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000&&(!half||n>=.01)),path,
    half?'Drei positive Halbausdehnungen ab 0,01 m erwartet':'Drei endliche Koordinaten erwartet')
}

export function parseGame(value:unknown):GameDefinition {
  fields(value,'version title objective world seconds resource player objects combat kit presentation story squad experience','game')
  const g=value as GameDefinition
  expect(g.version===1,'version','Nur Version 1 wird unterstützt')
  label(g.title,'title');label(g.objective,'objective',200);label(g.resource,'resource',24)
  number(g.seconds,'seconds',1,3600)
  fields(g.player,'controller health camera spawn','player')
  const p=g.player
  expect(['vehicle','character'].includes(p.controller),'player.controller','vehicle oder character erwartet')
  expect(p.camera==='top'||p.camera===(p.controller==='vehicle'?'vehicle.chase':'third-person'),'player.camera','Kamera passt nicht zur Steuerung')
  number(p.health,'player.health',1)
  if(p.spawn!==undefined) vector(p.spawn,'player.spawn')
  if(g.presentation!==undefined)expect(validPresentation(g.presentation),'presentation','Ungültiges Darstellungsprofil')
  if(g.kit!==undefined){
    const k=g.kit
    fields(k,'mode waves ammo meds boosts doubleJump','kit')
    expect(p.controller==='character'&&kitModes.includes(k.mode)&&typeof k.doubleJump==='boolean','kit','Figur und gültiges Profil erforderlich')
    number(k.waves,'kit.waves',1,k.mode==='defense'||k.mode==='waves'?12:1)
    number(k.ammo,'kit.ammo',0,999)
    number(k.meds,'kit.meds',0,9)
    number(k.boosts,'kit.boosts',0,9)
    expect(k.mode==='action'||k.mode==='trial'||g.combat,'kit','Wachen erforderlich')
  }
  label(g.world,'world',180)
  if(g.world!=='arena') {
    expect(/^[\w.-]+@\d+(#[a-f0-9]{64})?$/.test(g.world),'world','Forma-Welt mit Revision erwartet')
    expect(!p.spawn,'player','Forma verwendet den Start der Karte')
    if(p.controller==='character')expect(g.world.includes('#'),'world','Für Figuren ist ein geprüftes Forma-Paket erforderlich')
  }
  expect(Array.isArray(g.objects)&&g.objects.length>0&&g.objects.length<=32,'objects','1 bis 32 Objekte erwartet')
  const ids=new Map<string,GameObject>(),ready=new Set<string>(),doors=new Set<string>()
  let win=false,points=0,grants=0
  for(const [i,o] of g.objects.entries()) {
    const path='objects['+i+']'
    fields(o,'id kind center marker prop half trigger',path)
    expect(typeof o.id==='string' && /^[a-z][a-z0-9-]{0,39}$/.test(o.id)&&!ids.has(o.id),path+'.id','Eindeutige Kleinbuchstaben-ID erwartet')
    ids.set(o.id,o)
    expect(['gate','pickup','switch','hazard','finish','wall','door'].includes(o.kind),path+'.kind','Unbekannter Objekttyp')
    vector(o.half,path+'.half',true)
    if(o.prop!==undefined){
      label(o.prop,path+'.prop')
      expect(o.center===undefined&&o.marker===undefined&&g.world!=='arena'&&p.controller==='character',path+'.prop','Nur eine Forma-Objektbindung erlaubt')
    }else if(o.marker!==undefined) {
      label(o.marker,path+'.marker')
      expect(o.center===undefined && g.world!=='arena',path+'.marker','Marker nur in Forma und ohne center')
    } else {
      expect(g.world==='arena'||p.controller==='vehicle',path+'.marker','Figurenziele benötigen Forma-Marker')
      vector(o.center,path+'.center')
    }
    if(g.world==='arena') {
      expect([0,2].every(k=>Math.abs(o.center![k])+o.half[k]<=80),path+'.center','Außerhalb der Arena')
    }
    const t=o.trigger
    if(o.kind==='wall'||o.kind==='door') {
      expect(t===undefined&&g.world==='arena',path,'Solide Blöcke nur in der Arena und ohne Trigger')
      continue
    }
    const at=path+'.trigger'
    fields(t,'on once requires anyOf minHealth minScore cost health points grant open hideProp showProp respawn end',at)
    expect(t && ['enter','use','exit'].includes(t.on),at+'.on','enter, use oder exit erwartet')
    for(const k of ['once','respawn'] as const) if(t[k]!==undefined) expect(typeof t[k]==='boolean',at+'.'+k,'Boolean erwartet')
    for(const k of ['cost','points','grant','minScore','health'] as const)
      if(t[k]!==undefined) number(t[k],at+'.'+k,k==='health'?-1000000:0)
    if(t.end!==undefined) expect(['win','lose'].includes(t.end)&&!t.respawn,at+'.end','win oder lose ohne Respawn erwartet')
    if(t.requires!==undefined) expect(Array.isArray(t.requires)&&t.requires.length<=32&&t.requires.every(id=>ready.has(id)),at+'.requires','Nur vorherige Trigger referenzieren')
    if(t.anyOf!==undefined)expect(Array.isArray(t.anyOf)&&t.anyOf.length>0&&t.anyOf.length<=32&&t.anyOf.every(id=>ready.has(id)),at+'.anyOf','Mindestens einen vorherigen Trigger angeben')
    if(t.minHealth!==undefined)number(t.minHealth,at+'.minHealth',1,p.health)
    if((t.anyOf||t.minHealth)&&g.kit&&['waves','defense','survival'].includes(g.kit.mode))
      throw Error(at+' · Dieses Profil wertet keine räumlichen Trigger aus')
    if(t.hideProp!==undefined||t.showProp!==undefined){
      const key=t.hideProp!==undefined?'hideProp':'showProp'
      label(t[key],at+'.'+key)
      expect(!g.objects.slice(0,i).some(a=>a.trigger?.[key]===t[key])&&(t.hideProp===undefined||t.showProp===undefined),at,'Doppelte Forma-Schaltung')
      expect(g.world!=='arena'&&p.controller==='character'&&t.once!==false&&!(t.hideProp&&t.showProp),at,'Ungültige Forma-Schaltung')
      if(t.showProp)expect(g.objects.slice(0,i).some(a=>a.trigger?.hideProp===t.showProp&&t.requires?.includes(a.id)),at,'Öffnung als Voraussetzung fehlt')
    }
    if(t.open!==undefined) {
      expect(typeof t.open==='string'&&!doors.has(t.open)&&t.once!==false,at+'.open','Tür einmalig öffnen')
      doors.add(t.open)
    }
    if(o.kind==='pickup') expect(t.once!==false,at+'.once','Aufheben ist einmalig')
    ready.add(o.id)
    win ||= t.end==='win'
  }
  if(p.spawn) expect(Math.abs(p.spawn[0])<79&&Math.abs(p.spawn[2])<79&&p.spawn[1]>=0,'player.spawn','Start außerhalb der Arena')
  for(const id of doors) expect(ids.get(id)?.kind==='door','open','Unbekannte Tür '+id)
  for(const o of g.objects) {
    if(o.kind==='door') expect(doors.has(o.id),o.id,'Auslöser zum Öffnen fehlt')
    if(!o.trigger) {
      const start=p.spawn??[0,0,0]
      expect(!start.every((v,k)=>Math.abs(v-o.center![k])<o.half[k]+(k===1 ? .01 : .3)),o.id,'Start im Hindernis')
    }
  }
  if(g.combat!==undefined) {
    expect(p.controller==='character','combat','Figur erforderlich')
    const c=g.combat
    fields(c,'weapon clear enemies','combat')
    expect(typeof c.clear==='boolean','combat.clear','Boolean erwartet')
    fields(c.weapon,'range damage cooldownMs','combat.weapon')
    function weapon(w:Weapon,path:string) {
      expect(Number.isFinite(w.range)&&w.range>=.5&&w.range<=40,path+'.range','0,5 bis 40 m erwartet')
      number(w.damage,path+'.damage',1)
      number(w.cooldownMs,path+'.cooldownMs',50,60000)
    }
    weapon(c.weapon,'combat.weapon')
    expect(Array.isArray(c.enemies)&&c.enemies.length>0&&c.enemies.length<=12,'combat.enemies','1 bis 12 Gegner erwartet')
    const names=new Set(ids.keys())
    const starts:number[][]=g.world!=='arena'?[]:[[p.spawn?.[0]??0,p.spawn?.[2]??0]]
    for(const [i,e] of c.enemies.entries()){
      const path='combat.enemies['+i+']'
      fields(e,'id spawn patrol spawnMarker patrolMarker speed sight health range damage cooldownMs windupMs reward awareness',path)
      expect(typeof e.id==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(e.id)&&!names.has(e.id),path+'.id','Eindeutige ID erwartet')
      names.add(e.id)
      if(g.world!=='arena'){
        label(e.spawnMarker,path+'.spawnMarker')
        if(e.patrol)label(e.patrolMarker,path+'.patrolMarker')
      }else expect(!e.spawnMarker&&!e.patrolMarker,path,'Marker nur in Forma')
      weapon(e,path)
      number(e.health,path+'.health',1)
      number(e.reward,path+'.reward')
      number(e.windupMs,path+'.windupMs',50,10000)
      expect(Number.isFinite(e.speed)&&e.speed>=.1&&e.speed<=12,path+'.speed','0,1 bis 12 m/s erwartet')
      expect(Number.isFinite(e.sight)&&e.sight>=e.range&&e.sight<=60,path+'.sight','Sichtweite zwischen Angriffsreichweite und 60 m erwartet')
      for(const k of ['spawn','patrol'] as const) {
        const pos=e[k]
        if(k==='patrol'&&pos===undefined)continue
        expect(Array.isArray(pos)&&pos.length===2&&pos.every(n=>Number.isFinite(n)&&Math.abs(n)<=79),path+'.'+k,'XZ-Paar in der Arena erwartet')
        for(const o of g.objects) if(!o.trigger&&o.center![1]+o.half[1]>.05&&o.center![1]-o.half[1]<=1.5)
          expect([0,2].some((axis,j)=>Math.abs(pos[j]-o.center![axis])>o.half[axis]+.4),path+'.'+k,'Zu nah an '+o.id)
      }
      expect(starts.every(a=>Math.hypot(a[0]-e.spawn[0],a[1]-e.spawn[1])>=1),path+'.spawn','Überlappende Startpunkte')
      starts.push(e.spawn)
      points+=e.reward
    }
  }
  // Optimistic closure ignores spending and geometry but rejects self-funded cycles.
  const possible=new Set<string>()
  for(let pass=0;pass<ready.size;pass++) {
    for(const o of g.objects) {
      const t=o.trigger
      if(!t||possible.has(o.id)||t.requires?.some(id=>!possible.has(id))||
          (t.anyOf&&!t.anyOf.some(id=>possible.has(id)))||(t.minScore??0)>points||(t.cost??0)>grants) continue
      possible.add(o.id)
      if(t.end) continue
      if(t.points) points=t.once===false?Infinity:points+t.points
      if(t.grant) grants=t.once===false?Infinity:grants+t.grant
    }
  }
  for(const id of ready) expect(possible.has(id),id,'Punkte, Ressourcen oder Voraussetzungen nicht erreichbar')
  if(g.experience!==undefined){
    expect(p.controller==='character','experience','Figur erforderlich')
    checkExperience(g.experience,g.objects.map(o=>o.id))
  }
  if(g.story!==undefined){expect(g.story,'story','Mission erwartet');compileStory(g,60)}
  else expect(win,'objects','Mindestens ein Sieg-Auslöser fehlt')
  if(g.squad!==undefined)expect(g.squad,'squad','Gruppe erwartet')
  npcPacket(g)
  return g
}

export function gameObjects(g:GameDefinition,track?:TrackLayout) {
  return g.objects.map(o=>{
    const prop=o.prop?track?.profile?.colliders.filter(c=>!c.trigger&&c.src===o.prop):undefined
    if(o.prop)expect(prop?.length===1&&prop[0].c,o.id,'Keine eindeutige Prop-Kollision · '+o.prop)
    const center=prop?.[0].c??o.center??track?.markers?.find(m=>m.id===o.marker)?.position
    expect(center,o.id,'Marker fehlt in dieser Welt · '+o.marker)
    return {...o,center}
  })
}
