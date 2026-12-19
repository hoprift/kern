import type {EngineRuntime,Snapshot} from './engine-bridge.ts'
import {GameSession,type GameEvent,type Input,type WorldSource} from './session.ts'
import {parseGame,type GameDefinition} from './game-definition.ts'
import {worldKey} from './forma/profile.ts'
import {RESTART} from './round.ts'

export const GAMEPLAY_VERSION=1
export interface MarkerGame {
  schema:1
  game:'markerRound'
  kern:'0.21.0'
  pin:{world:{id:string;revision:number};manifestHash:string}
  spawn:string
  goals:string[]
  seconds:60|90
  layout?:{ordered?:boolean;target?:number}
  extra?:boolean
}
export type GameplayDefinition=GameDefinition|MarkerGame
export interface GameplayOptions {world?:WorldSource;tickRate?:30|60|120}
type Run=[count:number,x:number,y:number,actions:number]
export interface GameplaySave {
  version:1
  kern:string
  definition:GameplayDefinition
  tickRate:30|60|120
  tick:number
  running:boolean
  runs:Run[]
  hash:string
}

function normalize(value:GameplayDefinition,world?:WorldSource):GameplayDefinition{
  if(!value||typeof value!=='object')throw Error('Spieldefinition fehlt')
  if(!('game' in value)){
    const g=parseGame(value)
    if((g.world==='arena'?undefined:g.world)!==world?.revision)throw Error('Weltrevision passt nicht')
    return structuredClone(g)
  }
  const {schema,game,kern,pin,spawn,goals,seconds,layout}=value
  if(schema!==1||game!=='markerRound'||kern!=='0.21.0'||![60,90].includes(seconds)||
    !pin?.world||typeof pin.world.id!=='string'||!Number.isSafeInteger(pin.world.revision)||
    typeof pin.manifestHash!=='string'||!/^[a-f0-9]{64}$/.test(pin.manifestHash)||
    !world||world.revision!==worldKey(pin))throw Error('Studio-Version oder Weltrevision passt nicht')
  const markers=world.layout.markers
  if(!markers?.some(m=>m.id===spawn&&m.kind==='spawn')||!Array.isArray(goals)||!goals.length||
    goals.length>64||new Set(goals).size!==goals.length||
    goals.some(id=>!markers.some(m=>m.id===id&&m.kind==='goal')))throw Error('Ungültige Studio-Marker')
  const ordered=layout?.ordered??true,target=layout?.target??goals.length
  if(typeof ordered!=='boolean'||!Number.isInteger(target)||target<1||target>goals.length)throw Error('Ungültiges Rundenziel')
  return {schema,game,kern,pin:{world:{id:pin.world.id,revision:pin.world.revision},manifestHash:pin.manifestHash},
    spawn,goals:[...goals],seconds,layout:{ordered,target}}
}

function open(rt:EngineRuntime,d:GameplayDefinition,hz:number,world?:WorldSource){
  if(!('game' in d))return GameSession.game(rt,d,hz,world)
  return GameSession.load(rt,{scene:'forma',world,tickRate:hz,markerRound:{
    countdownTicks:0,limitTicks:hz*d.seconds,ordered:d.layout!.ordered,targetPoints:d.layout!.target,
    bindings:[{role:'spawn',id:d.spawn},...d.goals.map(id=>({role:'goal' as const,id}))]
  }})
}

function read(session:GameSession){
  const game=session.gameStatus(),round=session.round
  return {tick:session.tick,phase:game?.phase??round!.phase,score:game?.score??round!.score,
    elapsed:game?.elapsed??round!.elapsed,game,round,combat:session.combatStatus(),kit:session.kitStatus(),
    npcs:session.npcStatus(),story:session.storyStatus(),vehicle:session.vehicleStatus(),character:session.characterState(),actor:session.actor}
}
export type GameplayState=ReturnType<typeof read>
export type GameplayEvent=
  | {type:'signal';tick:number;signal:GameEvent}
  | {type:'trigger'|'goal'|'enemyDown';tick:number;id:string}
  | {type:'score'|'health'|'resource'|'wave'|'base';tick:number;before:number;after:number}
  | {type:'npc';tick:number;id:string;mode:string;health:number;faction:string}
  | {type:'perception';tick:number;id:string;cue:string}
  | {type:'rule';tick:number;id:string}
  | {type:'stage';tick:number;stage:number;title:string}
  | {type:'value';tick:number;id:string;before:number;after:number}
  | {type:'finished';tick:number;phase:string}
export interface GameplayFrame {state:GameplayState;events:GameplayEvent[];transforms:Snapshot}

// Keep only scalar values so consumers can retain or mutate their own frames.
function previous(s:GameplayState){
  return {people:s.npcs?.people.map(p=>({mode:p.mode,health:p.health})),cues:s.npcs?.guards.map(g=>g.cue),stage:s.story?.stage,values:{...s.story?.values},phase:s.phase,score:s.score,health:s.game?.health,resource:s.game?.resource,
    wave:s.kit?.wave,base:s.kit?.base,low:s.round?.maskLow??0,high:s.round?.maskHigh??0,
    alive:s.combat?.enemies.reduce((bits,e,i)=>e.health?bits|(1<<i):bits,0)??0}
}
function events(out:GameplayEvent[],a:ReturnType<typeof previous>,b:GameplayState,mask:number,ids:string[]){
  const tick=b.tick
  if(b.round){
    const r=b.round
    const low=r.maskLow&~a.low,high=r.maskHigh&~a.high
    ids.forEach((id,i)=>{if((i<32?low:high)&(1<<(i%32)))out.push({type:'goal',tick,id})})
  }else if(mask)ids.forEach((id,i)=>{if(mask&(1<<i))out.push({type:'trigger',tick,id})})
  function delta(type:'score'|'health'|'resource'|'wave'|'base',before?:number,after?:number){
    if(before!==undefined&&after!==undefined&&before!==after)out.push({type,tick,before,after})
  }
  delta('score',a.score,b.score)
  delta('health',a.health,b.game?.health)
  delta('resource',a.resource,b.game?.resource)
  delta('wave',a.wave,b.kit?.wave)
  delta('base',a.base,b.kit?.base)
  b.combat?.enemies.forEach((e,i)=>{
    if((!e.health||a.wave!==b.kit?.wave)&&(a.alive&(1<<i)))out.push({type:'enemyDown',tick,id:e.id})
  })
  b.npcs?.people.forEach(({id,health,mode,faction},i)=>{
    if(a.people?.[i].mode!==mode||a.people[i].health!==health)out.push({type:'npc',tick,id,mode,health,faction})
  })
  b.npcs?.guards.forEach(({id,cue},i)=>{
    if(a.cues?.[i]!==cue)out.push({type:'perception',tick,id,cue})
  })
  if(a.phase!==b.phase&&ended(b))out.push({type:'finished',tick,phase:b.phase})
}
function ended(s:GameplayState){return s.phase!=='running'&&s.phase!=='countdown'}
function valid(x:number,y:number,actions:number){
  return Number.isFinite(x)&&Math.abs(x)<=1&&Number.isFinite(y)&&Math.abs(y)<=1&&
    Number.isInteger(actions)&&actions>=0&&actions<=0xffffffff&&!(actions&RESTART)
}

// One live input per fixed tick. Checkpoints reconstruct hidden Rust state, including input edges.
export function gameplay(rt:EngineRuntime,version:string,value:GameplayDefinition,options:GameplayOptions={},save?:GameplaySave){
  const {world,tickRate=60}=options
  if(![30,60,120].includes(tickRate))throw Error('30, 60 oder 120 Hz erwartet')
  const d=normalize(value,world)
  const ids='game' in d?d.goals:d.objects.filter(o=>o.trigger).map(o=>o.id)
  const runs:Run[]=[]
  const dt=1/tickRate
  let session=open(rt,d,tickRate,world)
  let batch:GameplayEvent[]=[]
  const listen=()=>session.onEvent(signal=>batch.push({type:'signal',tick:signal.tick,signal}))
  try{
    if(save){
      if(save.tickRate!==tickRate||save.version!==GAMEPLAY_VERSION||save.kern!==version||typeof save.running!=='boolean'||
         !Number.isSafeInteger(save.tick)||save.tick<0||save.tick>d.seconds*tickRate||
         !Array.isArray(save.runs)||save.runs.length>save.tick)throw Error('Inkompatibler Spielstand')
      session.start()
      for(const row of save.runs){
        if(!Array.isArray(row)||row.length!==4)throw Error('Ungültiger Eingabeblock')
        const [count,x,y,actions]=row
        if(!Number.isSafeInteger(count)||count<1||count>save.tick-session.tick||!valid(x,y,actions))
          throw Error('Ungültiger Eingabeblock')
        const input={x,y,actions}
        for(let i=0;i<count;i++){
          if(session.status!=='running'||'game' in d&&session.round!.phase!=='running')throw Error('Eingaben nach Spielende')
          session.advance(dt,input)
        }
        runs.push([count,x,y,actions])
      }
      if(session.tick!==save.tick||session.hash!==save.hash||save.running&&ended(read(session)))throw Error('Spielstand weicht ab')
      if(!save.running)session.pause()
    }
    listen()
  }catch(e){session.dispose();throw e}
  let prior=previous(read(session))
  return Object.freeze({
    version:GAMEPLAY_VERSION,tickRate,
    get status(){return session.status},
    get definition(){return structuredClone(d)},
    state:()=>read(session),
    start(){if(ended(read(session)))throw Error('Spiel beendet');session.start()},
    pause(){session.pause()},
    restart(){
      if(session.status==='disposed')throw Error('Spiel beendet')
      const fresh=open(rt,d,tickRate,world)
      session.dispose();session=fresh;prior=previous(read(session));runs.length=0;listen()
    },
    step(input:Input={x:0,y:0,actions:0}):GameplayFrame{
      if(!valid(input.x,input.y,input.actions))throw Error('Ungültige Eingabe')
      batch=[]
      if(session.status!=='running')return {state:read(session),events:batch,transforms:session.frame(0)}
      session.advance(dt,input)
      const b=read(session)
      const last=runs.at(-1)
      if(last&&last[1]===input.x&&last[2]===input.y&&last[3]===input.actions)last[0]++
      else runs.push([1,input.x,input.y,input.actions])
      if(b.story&&prior.stage!==undefined&&'story' in d){
        const {stage,title,activated,values}=b.story
        d.story!.stages[prior.stage].rules.forEach((r,i)=>{
          if(activated&(1<<i))batch.push({type:'rule',tick:b.tick,id:r.id})
        })
        for(const [id,after] of Object.entries(values)){
          const before=prior.values[id]
          if(before!==after)batch.push({type:'value',tick:b.tick,id,before,after})
        }
        if(stage!==prior.stage)batch.push({type:'stage',tick:b.tick,stage,title})
      }
      events(batch,prior,b,session.activations,ids)
      prior=previous(b)
      if(ended(b))session.pause()
      return {state:b,events:batch,transforms:session.transforms()}
    },
    save():GameplaySave{
      return {version:GAMEPLAY_VERSION,kern:version,definition:structuredClone(d),tickRate,
        tick:session.tick,running:session.status==='running',runs:structuredClone(runs),hash:session.hash}
    },
    dispose(){session.dispose()}
  })
}
export type Gameplay=ReturnType<typeof gameplay>
