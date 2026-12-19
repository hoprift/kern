import type {TrackLayout} from './track.ts'

type Vec=[number,number,number]
export interface Trigger {
  on:'enter'|'use'|'exit'
  once?:boolean
  requires?:string[]
  minScore?:number
  cost?:number
  health?:number
  points?:number
  grant?:number
  open?:string
  respawn?:boolean
  end?:'win'|'lose'
}
export interface GameObject {
  id:string
  kind:'gate'|'pickup'|'switch'|'hazard'|'finish'|'wall'|'door'
  center?:Vec
  marker?:string
  half:Vec
  trigger?:Trigger
}
export interface GameDefinition {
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
  fields(value,'version title objective world seconds resource player objects','game')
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
  label(g.world,'world',180)
  if(g.world!=='arena') {
    expect(/^[\w.-]+@\d+(#[a-f0-9]{64})?$/.test(g.world),'world','Forma-Welt mit Revision erwartet')
    expect(p.controller==='vehicle'&&!p.spawn,'player','Forma verwendet den Fahrzeugstart der Karte')
  }
  expect(Array.isArray(g.objects)&&g.objects.length>0&&g.objects.length<=32,'objects','1 bis 32 Objekte erwartet')
  const ids=new Map<string,GameObject>(),ready=new Set<string>(),doors=new Set<string>()
  let win=false,points=0,grants=0
  for(const [i,o] of g.objects.entries()) {
    const path='objects['+i+']'
    fields(o,'id kind center marker half trigger',path)
    expect(typeof o.id==='string' && /^[a-z][a-z0-9-]{0,39}$/.test(o.id)&&!ids.has(o.id),path+'.id','Eindeutige Kleinbuchstaben-ID erwartet')
    ids.set(o.id,o)
    expect(['gate','pickup','switch','hazard','finish','wall','door'].includes(o.kind),path+'.kind','Unbekannter Objekttyp')
    vector(o.half,path+'.half',true)
    if(o.marker!==undefined) {
      label(o.marker,path+'.marker')
      expect(o.center===undefined && g.world!=='arena',path+'.marker','Marker nur in Forma und ohne center')
    } else vector(o.center,path+'.center')
    if(g.world==='arena') {
      expect([0,2].every(k=>Math.abs(o.center![k])+o.half[k]<=80),path+'.center','Außerhalb der Arena')
    }
    const t=o.trigger
    if(o.kind==='wall'||o.kind==='door') {
      expect(t===undefined&&g.world==='arena',path,'Solide Blöcke nur in der Arena und ohne Trigger')
      continue
    }
    const at=path+'.trigger'
    fields(t,'on once requires minScore cost health points grant open respawn end',at)
    expect(t && ['enter','use','exit'].includes(t.on),at+'.on','enter, use oder exit erwartet')
    for(const k of ['once','respawn'] as const) if(t[k]!==undefined) expect(typeof t[k]==='boolean',at+'.'+k,'Boolean erwartet')
    for(const k of ['cost','points','grant','minScore','health'] as const)
      if(t[k]!==undefined) number(t[k],at+'.'+k,k==='health'?-1000000:0)
    if(t.end!==undefined) expect(['win','lose'].includes(t.end)&&!t.respawn,at+'.end','win oder lose ohne Respawn erwartet')
    if(t.requires!==undefined) expect(Array.isArray(t.requires)&&t.requires.length<=32&&t.requires.every(id=>ready.has(id)),at+'.requires','Nur vorherige Trigger referenzieren')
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
  // Optimistic closure ignores spending and geometry but rejects self-funded cycles.
  const possible=new Set<string>()
  for(let pass=0;pass<ready.size;pass++) {
    for(const o of g.objects) {
      const t=o.trigger
      if(!t||possible.has(o.id)||t.requires?.some(id=>!possible.has(id))||
          (t.minScore??0)>points||(t.cost??0)>grants) continue
      possible.add(o.id)
      if(t.end) continue
      if(t.points) points=t.once===false?Infinity:points+t.points
      if(t.grant) grants=t.once===false?Infinity:grants+t.grant
    }
  }
  for(const id of ready) expect(possible.has(id),id,'Punkte, Ressourcen oder Voraussetzungen nicht erreichbar')
  expect(win,'objects','Mindestens ein Sieg-Auslöser fehlt')
  return g
}

export function gameObjects(g:GameDefinition,track?:TrackLayout) {
  return g.objects.map(o=>{
    const center=o.center??track?.markers?.find(m=>m.id===o.marker)?.position
    expect(center,o.id,'Marker fehlt in dieser Welt · '+o.marker)
    return {...o,center}
  })
}
