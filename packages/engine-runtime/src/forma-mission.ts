import {ABILITY,inventoryStatus,PROGRESSION_ACTION as action} from './story.ts'
import {reviseMission} from './mission-edits.ts'
import type {Blueprint} from './blueprint.ts'
import {planBlueprint,type MissionPlan} from './mission-plan.ts'
import {composeMission} from './mission-rules.ts'
import type {WorldSource} from './session.ts'
import type {EngineRuntime} from './engine-bridge.ts'
import {parseGame,type GameDefinition,type GameObject} from './game-definition.ts'
import {KIT_ACTION,ATTACK,USE,buildGame} from './game.ts'
import {CHARACTER_ACTION} from './character.ts'
import {encodeMeta,runReplay} from './replay.ts'
import {GroundQueries,type Agent} from './forma/ground.ts'
import type {FormaMarker,Vec3} from './forma/package.ts'

export interface MissionOptions {
  blueprint?:Blueprint
  title?:string
  seconds?:number
  ordered?:boolean
  target?:number
  mode?:'run'|'infiltration'|'prompt'
  idea?:string
  edits?:string[]
  guards?:{spawn:string;patrol?:string}[]
  barrier?:string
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

function infiltration(base:ReturnType<typeof markerMission>,options:MissionOptions){
  const {goals,definition:g}=base
  if(goals.length<2)throw Error('Für die Mission fehlen Sammelpunkt und Ausgang')
  const keys=goals.slice(0,-1),exit=goals.at(-1)!
  const guards=options.guards??keys.slice(0,3).map((m,i)=>({spawn:m.id,patrol:goals[i+1].id}))
  if(!Array.isArray(guards)||guards.length===0||guards.length>12)throw Error('1 bis 12 Wachposten erwartet')
  if(guards.some(a=>!a||typeof a.spawn!=='string'||(a.patrol!==undefined&&(!a.patrol||typeof a.patrol!=='string')))||new Set(guards.map(a=>a.spawn)).size!==guards.length)throw Error('Eindeutige Wachpunkte erwartet')
  const position=(id:string):[number,number]=>{
    const point=goals.find(m=>m.id===id)
    if(!point)throw Error('Wachpunkt fehlt in Forma · '+id)
    return [point.position[0],point.position[2]]
  }
  g.combat={weapon:{range:8,damage:25,cooldownMs:360},clear:false,enemies:guards.map((guard,i)=>({
    id:'guard-'+(i+1),spawnMarker:guard.spawn,spawn:position(guard.spawn),
    patrolMarker:guard.patrol,patrol:guard.patrol?position(guard.patrol):undefined,
    health:75,windupMs:950,range:3,damage:12,cooldownMs:1100,reward:200,speed:2.2,sight:13
  }))}
  const objects:GameObject[]=keys.map((m,i)=>({
    id:'key-'+(i+1),kind:'pickup',marker:m.id,half:g.objects[i].half,
    trigger:{on:'use',grant:1,points:10,requires:base.ordered&&i?['key-'+i]:[],hideProp:i===0?options.barrier:undefined}
  }))
  const finish={kind:'finish' as const,marker:exit.id,half:g.objects[goals.length-1].half}
  if(options.barrier)objects.push({...finish,id:'restore',kind:'switch',trigger:{on:'enter',requires:['key-1'],showProp:options.barrier}})
  objects.push({...finish,id:'escape',trigger:{on:'use',cost:keys.length,points:150,end:'win'}},
    {...finish,id:'assault',trigger:{on:'use',minScore:guards.length*200,points:50,end:'win'}})
  g.objects=objects
  g.resource='Schlüssel'
  g.objective='Mit E '+keys.length+' Schlüssel sammeln oder alle Wachen besiegen. Am Ausgang E drücken.'
  return {...base,definition:parseGame(g),target:goals.length}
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

function verify(rt:EngineRuntime,world:WorldSource,g:GameDefinition,path:Vec3[],hz:number,assault=false,plan?:MissionPlan,sprint=false,baseline=false){
  const {engine,characterId}=buildGame(rt,g,hz,world.layout)
  const raw=engine.raw,state=new Uint32Array(9)
  try {
    raw.start_recording(encodeMeta({format:'engine-replay',version:1,scene:'game',game:g,world:g.world,tickRate:hz}),30)
    const equipment=new Uint32Array(16)
    const story=new Uint32Array(23)
    let i=0,last=0
    const progression=g.story?.progression
    const actionsTaken=new Set<string>()
    function shop(tick:number,finale:boolean){
      if(!progression||baseline||tick%2)return 0
      const bag=inventoryStatus(story)
      const gear=sprint?'armor':'weapon'
      const choice=finale&&bag.level>=2&&!story[4]?'ability':
        bag.tonics&&state[2]<=65?'drink':
        bag[gear]<3&&bag.level>=bag[gear]+2&&bag.scrap>=bag[gear]+2?gear:
        bag.scrap&&bag.herbs&&bag.tonics<2?'craft':
        bag.coins>=progression.price&&!bag.herbs?'buy':
        bag.scrap>4?'sell':undefined
      if(!choice)return 0
      actionsTaken.add(choice)
      return action[choice]
    }
    for(let tick=0;tick<Math.min(180,g.seconds)*hz&&!state[0];tick++){
      const finale=!!(plan?.composition?.finale&&raw.story_state(story)&&story[0]===g.story!.stages.length-1)
      const transaction=shop(tick,finale)
      if(finale||plan?.hold||plan?.protect&&raw.story_state(story)&&story[0]===2){
        raw.kit_state(equipment)
        let actions=ATTACK|transaction
        if(!equipment[2]&&!equipment[3]&&!equipment[4])actions|=KIT_ACTION.swap
        if(state[2]&&state[2]<55&&tick%2===0)actions|=KIT_ACTION.heal
        if(tick===0)actions|=KIT_ACTION.boost
        if(plan?.protect&&story[1]%(10*hz)===0)actions|=ABILITY
        raw.set_input(0,0,actions)
        raw.step()
        raw.game_state(state)
        continue
      }
      const p=raw.entity_info(characterId!)
      while(i<path.length-1&&Math.hypot(p[0]-path[i][0],p[2]-path[i][2])<.24){i++;last=tick}
      if(tick-last>hz*((plan?.escort||plan?.composition?.home)&&i===path.length-1?18:3))throw Error('Bot blockiert bei Wegpunkt '+i+' · '+hz+' Hz')
      const dx=path[i][0]-p[0],dz=path[i][2]-p[2],d=Math.max(.2,Math.hypot(dx,dz))
      const use=state[7]&&tick%2===0&&(!assault||state[7]&(1<<(g.objects.length-1)))?USE:0
      const movement=plan?.kit?.mode==='stealth'?CHARACTER_ACTION.crouch:sprint||plan?.kit?.mode==='trial'?CHARACTER_ACTION.run:0
      raw.set_input(dx/d,-dz/d,CHARACTER_ACTION.directional|movement|use|transaction|(assault||plan?.clear||plan?.escort||plan?.composition&&!plan.composition.finale?ATTACK:0))
      raw.step()
      raw.game_state(state)
    }
    if(state[0]!==1)throw Error((state[0]===2?(plan?.kit?.mode==='stealth'?'Bot entdeckt':'Bot besiegt'):'Kein Sieg im Zeitlimit')+' · '+hz+' Hz')
    const ending=g.objects[state[8]-1]?.id
    if(!plan?.composition&&!plan?.hold&&g.combat&&ending!==(assault||plan?.clear&&!plan.pickups?'assault':plan?'deliver':'escape'))throw Error('Falscher Missionsabschluss')
    const bytes=raw.stop_recording()
    const replay=runReplay(rt,bytes,world.layout)
    if(!replay.ok)throw Error('Forma-Replay abgewichen · '+hz+' Hz')
    if(g.kit)raw.kit_state(equipment)
    const economy=progression&&raw.story_state(story)?{inventory:inventoryStatus(story),actions:[...actionsTaken]}:undefined
    return {hz,economy,health:plan?.composition?.blueprint.objectives.includes('defend')||plan?.protect||g.kit?.mode==='defense'?Math.min(state[2],equipment[10]):state[2],ticks:state[1],score:state[3],hash:replay.finalHash,bytes}
  }finally{engine.dispose()}
}

function testMission(rt:EngineRuntime,world:WorldSource,options:MissionOptions,plan?:MissionPlan,damage=12,stationary=false){
  if(options.mode!=='infiltration'&&(options.guards!==undefined||options.barrier!==undefined))throw Error('Wachen und Schranken benötigen Infiltration')
  if(options.mode!==undefined&&!['run','infiltration','prompt'].includes(options.mode))throw Error('Unbekannter Missionsmodus')
  const base=markerMission(world,options)
  const {definition,start,goals,ordered,target}=options.mode==='infiltration'?infiltration(base,options):base
  if(plan){
    composeMission(definition,goals,plan,damage,start)
    if(stationary)for(const enemy of definition.combat?.enemies??[]){
      delete enemy.patrol
      delete enemy.patrolMarker
    }
    parseGame(definition)
  }
  const {engine}=buildGame(rt,definition,60,world.layout)
  const legs:ReturnType<typeof findRoute>[]=[]
  try {
    const ground=new GroundQueries(world.layout.profile!,()=>engine.raw)
    for(const m of [start,...goals]){
      const hit=ground.at(m.position,walker)
      if(!hit.ok||Math.abs(hit.y-m.position[1])>.45)throw Error('Forma-Marker '+m.id+' · '+(hit.ok?'Bodenhöhe':hit.reason))
    }
    for(const enemy of definition.combat?.enemies??[]){
      if(!enemy.patrolMarker)continue
      const a=goals.find(m=>m.id===enemy.spawnMarker)!,b=goals.find(m=>m.id===enemy.patrolMarker)!
      if(!ground.path(a.position,b.position,{...walker,radius:.4}).length)throw Error('Patrouille blockiert · '+enemy.id)
    }
    const pending=plan?.composition||plan?.escort?goals.slice(0,plan.pickups):goals.slice()
    const exit=plan?.composition?(plan.composition.home?start:undefined):plan?.escort?start:(definition.combat||plan?.pickups)?pending.pop():undefined
    let last=start
    while(pending.length){
      if(!ordered)pending.sort((a,b)=>distance(last.position,a.position)-distance(last.position,b.position))
      const next=pending.shift()!
      legs.push(findRoute(ground,last,next))
      last=next
    }
    if(exit)legs.push(findRoute(ground,last,exit))
  }finally{engine.dispose()}
  const required=plan?.hold?[]:plan?.composition||plan?.escort?legs:legs.slice(0,target)
  const path=required.flatMap(l=>l.path)
  const runs=[60,30,120].map(hz=>verify(rt,world,definition,path,hz,false,plan))
  const sprints=plan?.composition?[60,30,120].map(hz=>verify(rt,world,definition,path,hz,false,plan,true)):[]
  const baseline=definition.story?.progression?verify(rt,world,definition,path,60,false,plan,false,true):undefined
  if(baseline)for(const run of [...runs,...sprints]){
    const bag=run.economy?.inventory
    if(!bag||bag.level<2||!bag.tonics&&!run.economy?.actions.includes('craft')||!bag.weapon&&!bag.armor)
      throw Error('Fortschritt im Spieltest unerreichbar')
  }
  const combatRuns=(plan?plan.either:definition.combat)?[60,30,120].map(hz=>verify(rt,world,definition,path,hz,true,plan)):[]
  const alternative=required.flatMap(l=>l.bypass.length?l.bypass:l.path)
  let alternateReplay:Uint8Array|undefined
  if(required.some(l=>l.bypass.length)){
    try{alternateReplay=verify(rt,world,definition,alternative,60,false,plan).bytes}
    catch(error){if(!/Bot blockiert|Kein Sieg|Bot besiegt/.test((error as Error).message))throw error}
  }
  const tested=[...runs,...combatRuns,...sprints,...(baseline?[baseline]:[])]
  const health=Math.min(...tested.map(r=>r.health))
  const spareSeconds=definition.seconds-Math.max(...tested.map(r=>r.ticks/r.hz))
  const report={quality:{replays:tested.length,healthReserve:health,secondsReserve:spareSeconds,
      warnings:[...(health<20?['Wenig Restleben']:[]),...(spareSeconds<3?['Knappes Zeitlimit']:[]),...(required.some(l=>l.narrow)?['Engstellen im Weg']:[])]},
    target:plan?.composition?.visits.length??target,ordered,
    balance:baseline?{baseline:{health:baseline.health,ticks:baseline.ticks,hash:baseline.hash,inventory:baseline.economy?.inventory},
      builds:[...runs,...sprints].map(({hz,economy,health,ticks})=>({hz,...economy,health,ticks}))}:undefined,
    strategies:plan?.composition?[runs,sprints].flatMap((set,i)=>set.map(({hz,health,ticks,hash,score})=>({strategy:i?'sprint':'walk',hz,health,ticks,hash,score}))):undefined,
    health,combatTests:combatRuns.map(r=>({hz:r.hz,ticks:r.ticks,score:r.score,hash:r.hash})),meters:length(path),bypass:!!alternateReplay,
    spareSeconds,
    legs:legs.map(l=>({from:l.from,to:l.to,meters:l.meters,climb:l.climb,turns:l.turns,narrowSamples:l.narrow,extraMeters:l.extraMeters})),
    tests:runs.map(r=>({hz:r.hz,ticks:r.ticks,score:r.score,hash:r.hash}))}
  return {definition,report,replay:runs[0].bytes,combatReplay:combatRuns[0]?.bytes,alternateReplay}
}

export function prepareMission(rt:EngineRuntime,world:WorldSource,options:MissionOptions={}){
  if(options.edits!==undefined&&options.mode!=='prompt')throw Error('Folgeprompts benötigen eine Spielidee')
  if(options.blueprint!==undefined&&(options.mode!==undefined||options.idea!==undefined))throw Error('Spielplan und Modus schließen sich aus')
  const plan:MissionPlan|undefined=options.blueprint!==undefined?planBlueprint(options.blueprint):options.mode==='prompt'?reviseMission(options.idea??'',options.edits).plan:undefined
  const changes:string[]=[]
  let stationary=false
  let seconds=plan?.seconds??options.seconds??90
  const minimum=plan?.composition?.blueprint.duration??0
  if(seconds<=minimum){
    changes.push('Zeit für das Finale ergänzt · '+seconds+' → '+(minimum+30)+' s')
    seconds=minimum+30
  }
  let damage=plan?.difficulty==='hard'?32:plan?.difficulty==='easy'?6:12
  for(let attempt=0;attempt<8;attempt++){
    try {
      const result=testMission(rt,world,plan?{...options,title:plan.title,ordered:plan.ordered,target:plan.gates||undefined,seconds}:options,plan,damage,stationary)
      if(plan){
        const margin=plan.difficulty==='easy'?8:plan.difficulty==='hard'?2:5
        const needed=Math.min(plan.composition?180:Infinity,Math.ceil(seconds-result.report.spareSeconds)+margin)
        if(needed>seconds&&plan.kit?.mode!=='survival'){
          changes.push('Zeitreserve erhöht · '+seconds+' → '+needed+' s')
          seconds=needed
          continue
        }
        const reserve=plan.difficulty==='easy'?50:plan.difficulty==='hard'?10:25
        if(plan.guards&&result.report.health<reserve)throw Error('Zu wenig Restleben · '+result.report.health)
      }
      return {...result,report:{...result.report,plan,changes,damage:plan?.guards?damage:undefined}}
    }catch(error){
      if(!plan)throw error
      const msg=(error as Error).message
      if(!stationary&&plan.guards&&(msg.startsWith('Patrouille blockiert')||msg.startsWith('Bot blockiert')&&plan.clear)){
        changes.push(msg+' · Wachen bleiben an ihren Startmarkern')
        stationary=true
      }else if(msg.startsWith('Kein Sieg im Zeitlimit')&&seconds<180){
        const next=Math.min(180,Math.max(30,seconds*2))
        changes.push('Zeitlimit zu kurz · '+seconds+' → '+next+' s')
        seconds=next
      }else if((msg.startsWith('Bot besiegt')||msg.startsWith('Zu wenig Restleben'))&&damage>1){
        const next=Math.max(1,Math.floor(damage/2))
        changes.push(msg+' · Schaden '+damage+' → '+next)
        damage=next
      }else throw error
    }
  }
  throw Error('Keine spielbare Variante nach acht Prüfungen · '+changes.join(', '))
}
