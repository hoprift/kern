import type {WorldSource} from './session.ts'
import type {EngineRuntime} from './engine-bridge.ts'
import {parseGame,type GameDefinition,type GameObject} from './game-definition.ts'
import {buildGame} from './game.ts'
import {CHARACTER_ACTION} from './character.ts'
import {encodeMeta,runReplay} from './replay.ts'
import {GroundQueries,type Agent} from './forma/ground.ts'
import type {FormaMarker,Vec3} from './forma/package.ts'

export interface MissionOptions {
  title?:string
  seconds?:number
  ordered?:boolean
  target?:number
}
const walker:Agent={mode:'walk',radius:.36,height:1.8}
function distance(a:Vec3,b:Vec3){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}
function length(path:Vec3[]){return path.slice(1).reduce((sum,p,i)=>sum+distance(path[i],p),0)}

// Only bind rules to exported markers. No placement, terrain or props originate here.
export function markerMission(world:WorldSource,options:MissionOptions={}){
  const {markers,profile}=world.layout
  if(!profile||!markers||!/#([a-f0-9]{64})$/.test(world.revision))throw Error('Geprüftes Forma-Profil fehlt')
  const starts=markers.filter(m=>m.kind==='spawn')
  const goals=markers.filter(m=>m.kind==='goal')
  if(starts.length!==1||!goals.length||goals.length>12)throw Error('Forma benötigt genau einen Start und 1 bis 12 Zielmarker')
  const start=starts[0],ordered=options.ordered??true,target=options.target??goals.length
  if(typeof ordered!=='boolean'||!Number.isInteger(target)||target<1||target>goals.length)throw Error('Ungültige Zielanzahl oder Reihenfolge')
  if(new Set([start,...goals].map(m=>m.id)).size!==goals.length+1)throw Error('Doppelte Marker-ID')
  const objects:GameObject[]=[]
  for(const [i,m] of goals.entries()){
    if(!m.size||m.size.length!==3||!m.size.every(v=>Number.isFinite(v)&&v>0))throw Error('Forma-Zielgröße fehlt · '+m.id)
    const half:Vec3=[m.size[0]/2,m.size[1]/2,m.size[2]/2]
    for(const other of [start,...goals.slice(0,i)]){
      if(m.position.every((n,k)=>Math.abs(n-other.position[k])<=half[k]+(other.size?.[k]??0)/2))
        throw Error('Überlappende Forma-Marker · '+m.id+' / '+other.id)
    }
    objects.push({id:'goal-'+(i+1),kind:'gate',marker:m.id,half,trigger:{on:'enter',points:1,requires:ordered&&i?['goal-'+i]:[]}})
  }
  // Score first, then evaluate the win on the very same enter event.
  for(const [i,o] of objects.slice().entries())if(!ordered||i===target-1)
    objects.push({...o,id:'win-'+(i+1),kind:'finish',trigger:{on:'enter',minScore:target,end:'win'}})
  const definition=parseGame({version:1,world:world.revision,title:options.title??'Forma-Lauf',resource:'Ziele',seconds:options.seconds??90,
    objective:'Erreiche '+target+' von '+goals.length+' Zielen '+(ordered?'der Reihe nach':'in beliebiger Reihenfolge')+'.',
    player:{controller:'character',camera:'third-person',health:100},objects})
  return {definition,start,goals,ordered,target}
}

function findRoute(ground:GroundQueries,from:FormaMarker,to:FormaMarker){
  const a=from.position,b=to.position
  const path=ground.path(a,b,walker)
  if(!path.length)throw Error('Kein freier Weg · '+from.id+' → '+to.id)
  const middle=path[Math.floor(path.length/2)]
  // A virtual exclusion tests whether an independent bypass exists. It never changes the world.
  const bypass=path.length>=7?ground.path(a,b,{...walker,blockers:[{center:middle,radius:1.4,height:2}]}):[]
  const climb=path.slice(1).reduce((n,p,i)=>n+Math.max(0,p[1]-path[i][1]),0)
  let turns=0,narrow=0
  for(let i=1;i<path.length;i++){
    const [x,y,z]=path[i],dx=x-path[i-1][0],dz=z-path[i-1][2]
    if(i>1&&Math.abs(dx*(path[i-1][2]-path[i-2][2])-dz*(path[i-1][0]-path[i-2][0]))>.1)turns++
    const d=Math.hypot(dx,dz)
    if(d>.1&&[-1,1].every(side=>!ground.at([x+side*dz/d,y,z-side*dx/d],walker).ok))narrow++
  }
  return {from:from.id,to:to.id,path,bypass,turns,narrow,meters:length(path),extraMeters:bypass.length?length(bypass)-length(path):null,climb}
}

function verify(rt:EngineRuntime,world:WorldSource,g:GameDefinition,path:Vec3[],hz:number){
  const {engine,characterId}=buildGame(rt,g,hz,world.layout)
  const raw=engine.raw,state=new Uint32Array(9)
  try {
    raw.start_recording(encodeMeta({format:'engine-replay',version:1,scene:'game',game:g,world:g.world,tickRate:hz}),30)
    let i=0,last=0
    for(let tick=0;tick<Math.min(180,g.seconds)*hz&&!state[0];tick++){
      const p=raw.entity_info(characterId!)
      while(i<path.length-1&&Math.hypot(p[0]-path[i][0],p[2]-path[i][2])<.24){i++;last=tick}
      if(tick-last>hz*3)throw Error('Bot blockiert bei Wegpunkt '+i+' · '+hz+' Hz')
      const dx=path[i][0]-p[0],dz=path[i][2]-p[2],d=Math.max(.2,Math.hypot(dx,dz))
      raw.set_input(dx/d,-dz/d,CHARACTER_ACTION.directional)
      raw.step()
      raw.game_state(state)
    }
    if(state[0]!==1)throw Error('Kein Sieg im Zeitlimit · '+hz+' Hz')
    const bytes=raw.stop_recording()
    const replay=runReplay(rt,bytes,world.layout)
    if(!replay.ok)throw Error('Forma-Replay abgewichen · '+hz+' Hz')
    return {hz,ticks:state[1],score:state[3],hash:replay.finalHash,bytes}
  }finally{engine.dispose()}
}

export function prepareMission(rt:EngineRuntime,world:WorldSource,options:MissionOptions={}){
  const {definition,start,goals,ordered,target}=markerMission(world,options)
  const {engine}=buildGame(rt,definition,60,world.layout)
  const legs:ReturnType<typeof findRoute>[]=[]
  try {
    const ground=new GroundQueries(world.layout.profile!,()=>engine.raw)
    for(const m of [start,...goals]){
      const hit=ground.at(m.position,walker)
      if(!hit.ok||Math.abs(hit.y-m.position[1])>.45)throw Error('Forma-Marker '+m.id+' · '+(hit.ok?'Bodenhöhe':hit.reason))
    }
    const pending=goals.slice()
    let last=start
    while(pending.length){
      if(!ordered)pending.sort((a,b)=>distance(last.position,a.position)-distance(last.position,b.position))
      const next=pending.shift()!
      legs.push(findRoute(ground,last,next))
      last=next
    }
  }finally{engine.dispose()}
  const required=legs.slice(0,target)
  const path=required.flatMap(l=>l.path)
  const runs=[60,30,120].map(hz=>verify(rt,world,definition,path,hz))
  const alternative=required.flatMap(l=>l.bypass.length?l.bypass:l.path)
  let alternateReplay:Uint8Array|undefined
  if(required.some(l=>l.bypass.length)){
    try{alternateReplay=verify(rt,world,definition,alternative,60).bytes}
    catch(error){if(!/Bot blockiert|Kein Sieg/.test((error as Error).message))throw error}
  }
  const report={target,ordered,meters:length(path),bypass:!!alternateReplay,
    spareSeconds:definition.seconds-Math.max(...runs.map(r=>r.ticks/r.hz)),
    legs:legs.map(l=>({from:l.from,to:l.to,meters:l.meters,climb:l.climb,turns:l.turns,narrowSamples:l.narrow,extraMeters:l.extraMeters})),
    tests:runs.map(r=>({hz:r.hz,ticks:r.ticks,score:r.score,hash:r.hash}))}
  return {definition,report,replay:runs[0].bytes,alternateReplay}
}
