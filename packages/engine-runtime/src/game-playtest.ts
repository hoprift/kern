import type {EngineRuntime} from './engine-bridge.ts'
import {buildGame,ATTACK,USE} from './game.ts'
import {parseGame,type GameDefinition} from './game-definition.ts'
import {checkPlan,generateGame,planGame,type GamePlan} from './game-plan.ts'
import {encodeMeta,runReplay} from './replay.ts'
import {CHARACTER_ACTION} from './character.ts'

export interface Playtest {
  hz:number
  outcome:'won'|'lost'|'timeout'|'stuck'|'replay'
  ticks:number
  health:number
  score:number
  target:string
  replay:boolean
  hash:string
}

/** A controller, not a simulator. It reads transforms and sends ordinary movement and actions. */
export function playtest(rt:EngineRuntime,value:unknown,hz=60,onWin?:(bytes:Uint8Array)=>void):Playtest {
  const g=parseGame(value)
  if(g.world!=='arena'||![30,60,120].includes(hz))throw Error('Bot benötigt die Arena bei 30, 60 oder 120 Hz')
  const {engine,characterId,vehicleId}=buildGame(rt,g,hz)
  const raw=engine.raw,state=new Uint32Array(9)
  const combat=g.combat,packet=new Float32Array(2+(combat?.enemies.length??0)*6)
  const rules=g.objects.filter(o=>o.trigger)
  let target='start',progress=0,best=Infinity,previous=''
  try {
    raw.start_recording(encodeMeta({format:'engine-replay',version:1,game:g,scene:'game',tickRate:hz}),30)
    for(let i=0;i<Math.min(90,g.seconds)*hz&&!state[0];i++){
      const actor=raw.entity_info(characterId??vehicleId)
      const x=actor[0],z=actor[2]
      const obj=rules.find((o,j)=>o.kind!=='hazard'&&!(state[5]&(1<<j))&&o.trigger?.end!=='lose')
      if(!obj)break
      let [tx,,tz]=obj.center!
      let attacking=false
      target=obj.id
      if(characterId) {
        const hazard=rules.find(o=>o.kind==='hazard'&&o.center![2]+o.half[2]+.35>tz&&z>o.center![2]-o.half[2]-.45&&z>=tz)
        if(hazard){
          const [hx,,hzPos]=hazard.center!
          const side=(x<0?-1:1)
          tx=hx+side*(hazard.half[0]+1)
          tz=Math.abs(x-hx)<hazard.half[0]+.4?hzPos+hazard.half[2]+.9:hzPos-hazard.half[2]-.65
          target=hazard.id
        }else if(obj.kind==='finish'&&combat?.clear){
          raw.combat_state(packet)
          let nearest=Infinity
          for(let j=2;j<packet.length;j+=6){
            if(packet[j+2]<=0)continue
            const d=Math.hypot(packet[j]-x,packet[j+1]-z)
            if(d>=nearest)continue
            nearest=d
            attacking=true
            tx=packet[j];tz=packet[j+1]
            target=combat.enemies[(j-2)/6].id+'-'+packet[j+2]
          }
        }
      }
      const d=Math.hypot(tx-x,tz-z)
      if(target!==previous||d<best-.1){
        previous=target;progress=i;best=d
      }else if(i-progress>hz*5)break
      const attack=combat?.clear?ATTACK:0
      const use=state[7]&&i%2===0?USE:0
      if(characterId) {
        const hold=combat&&attacking&&d<combat.weapon.range*.8
        const scale=hold?0:1/Math.max(.5,d)
        raw.set_input((tx-x)*scale,(z-tz)*scale,attack|use|CHARACTER_ACTION.directional)
      }else raw.set_input(0,1,0)
      raw.step()
      raw.game_state(state)
    }
    const bytes=raw.stop_recording()
    const replay=runReplay(rt,bytes)
    if(replay.ok&&state[0]===1)onWin?.(bytes)
    const outcome=(!replay.ok?'replay':state[0]===1?'won':state[0]===2?'lost':state[0]===3?'timeout':'stuck')
    return {hz,outcome,ticks:state[1],health:state[2],score:state[3],target,replay:replay.ok,hash:replay.finalHash}
  }finally{engine.dispose()}
}

export interface GameAttempt {tests:Playtest[];change?:string}
export interface GameReport {ok:boolean;plan:GamePlan;definition:GameDefinition;attempts:GameAttempt[]}

// Keep the requested deadline and quantities. Only tune derived parameters.
function repair(g:GameDefinition,failed:Playtest,round:number){
  if(failed.outcome==='timeout'){
    const race=g.player.controller==='vehicle'
    const factor=race ? .65 : .84
    const points=g.objects.filter(o=>o.trigger||o.kind==='door')
    if(!race&&points.some((o,i)=>i>0&&Math.abs(o.center![2]-points[i-1].center![2])*factor<1.6))return
    for(const o of points)o.center![2]*=factor
    for(const e of g.combat?.enemies??[])e.spawn[1]*=factor
    return 'Strecke verkürzt, Zeitlimit beibehalten'
  }
  if(failed.outcome==='lost'&&g.combat){
    for(const e of g.combat.enemies){
      e.damage=Math.max(1,Math.floor(e.damage*.6))
      e.windupMs+=250
    }
    return 'Gegnerschaden reduziert und Vorwarnung verlängert'
  }
  if(failed.outcome==='stuck'&&round===0){
    for(const o of g.objects)if(o.kind==='pickup'||o.kind==='hazard')o.center![0]=o.kind==='pickup'?2.8:0
    return 'Sammelobjekte auf eine freie Spur verschoben'
  }
}

export function prepareGame(rt:EngineRuntime,idea:string|GamePlan):GameReport{
  const plan=typeof idea==='string'?planGame(idea):checkPlan(idea)
  const attempts:GameAttempt[]=[]
  let definition=generateGame(plan)
  for(let n=0;n<4;n++){
    const attempt:GameAttempt={tests:[]}
    attempts.push(attempt)
    for(const hz of [60,30,120]){
      const result=playtest(rt,definition,hz)
      attempt.tests.push(result)
      if(result.outcome!=='won')break
    }
    const failure=attempt.tests.find(t=>t.outcome!=='won')
    if(!failure)return {ok:true,plan,definition,attempts}
    if(n===3)break
    const candidate=structuredClone(definition)
    const change=repair(candidate,failure,n)
    if(!change||JSON.stringify(candidate)===JSON.stringify(definition))break
    try {definition=parseGame(candidate)}catch{break}
    attempt.change=change
  }
  return {ok:false,plan,definition,attempts}
}
