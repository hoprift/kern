import {movementConfig} from './experience.ts'
import {npcPacket} from './npcs.ts'
import {EngineBridge,type EngineRuntime} from './engine-bridge.ts'
import {compileStory} from './story.ts'
import {kitModes,gameObjects,parseGame,type GameDefinition} from './game-definition.ts'
import {MATERIAL_SETUP,setupRacing,setupTrack,type TrackLayout} from './track.ts'

import {solids,patrolMask,GroundQueries} from './forma/ground.ts'

export const KIT_ACTION={roll:1<<16,swap:1<<17,reload:1<<18,heal:1<<19,boost:1<<20} as const
export function kitStatus(s:Uint32Array){
  return {stamina:s[0],roll:s[1],melee:!!s[2],magazine:s[3],reserve:s[4],loading:s[5],meds:s[6],boosts:s[7],boost:s[8],
    wave:s[9],base:s[10],alert:s[11],kills:s[12],jumpSpent:!!s[13],exhausted:!!s[14],rollCooldown:s[15]}
}
export const ATTACK=1<<15
export const USE=1<<14
export function buildGame(rt:EngineRuntime,value:unknown,hz:number,track?:TrackLayout) {
  const definition=parseGame(value)
  if(definition.world!=='arena'&&!track) throw Error('Forma-Paket fehlt · '+definition.world)
  const engine=new EngineBridge(rt,definition.world==='arena'?80:track!.halfExtent,hz)
  try {
    const actor=installGame(engine,definition,track)
    return {engine,vehicleId:definition.player.controller==='vehicle'?actor:0,
      characterId:definition.player.controller==='character'?actor:undefined}
  } catch(e) {engine.dispose();throw e}
}

/** Install only on a fresh world. All event evaluation happens inside the fixed tick. */
export function installGame(engine:EngineBridge,g:GameDefinition,track?:TrackLayout) {
  const raw=engine.raw
  const objects=gameObjects(g,track)
  const [x,y,z]=g.player.spawn??[0,0,0]
  const doors=new Map<string,number>()
  if(g.world==='arena') {
    for(const o of objects) if(o.kind==='wall'||o.kind==='door') {
      const id=raw.add_static_box(...o.center,...o.half,0)
      if(!id) throw Error('Kollision abgelehnt · '+o.id)
      doors.set(o.id,id)
    }
  }
  let actor:number
  if(g.player.controller==='character') {
    const config=g.experience?movementConfig(g.experience):[]
    if(g.world==='arena'){
      if(!raw.add_static_box(0,-.5,0,80,.5,80,0)) throw Error('Boden fehlt')
      actor=raw.spawn_character(x,y,z,Math.PI,config)
    }else{
      const start=track?.markers?.find(m=>m.kind==='spawn')
      if(!track?.profile||!start)throw Error('Forma-Profil oder Start fehlt')
      setupTrack(raw,track,MATERIAL_SETUP)
      actor=raw.spawn_character(...start.position,start.yaw??0,config)
    }
  } else {
    const layout=g.world==='arena'?{halfExtent:80,spawn:{x,y:y+.5,z,yaw:0},obstacles:[],centerLine:[]}:track!
    actor=setupRacing(engine,layout,undefined,MATERIAL_SETUP,undefined,true)
  }
  const rules=objects.filter(o=>o.trigger)
  const bounds=Float32Array.from(rules.flatMap(o=>[...o.center,...o.half]))
  const words=Uint32Array.from(rules.flatMap(o=>{
    const t=o.trigger!
    const mask=(t.requires??[]).reduce((bits,id)=>bits|(1<<rules.findIndex(v=>v.id===id)),0)
    return [['enter','use','exit'].indexOf(t.on),Number(t.once!==false),mask,t.minScore??0,t.cost??0,
      t.health??0,t.points??0,t.grant??0,t.open?doors.get(t.open)!:0,Number(!!t.respawn),
      t.end==='win'?1:t.end==='lose'?2:0]
  }))
  if(!actor||!raw.configure_program(actor,Math.round(raw.tick_rate*g.seconds),g.player.health,bounds,words,compileStory(g,raw.tick_rate)))
    throw Error('Spielaufbau abgelehnt')
  if(rules.some(o=>o.trigger!.anyOf||o.trigger!.minHealth)){
    const packet=Uint32Array.from(rules.flatMap(({trigger:t})=>[
      (t!.anyOf??[]).reduce((bits,id)=>bits|(1<<rules.findIndex(o=>o.id===id)),0),t!.minHealth??0
    ]))
    if(!raw.configure_conditions(packet))throw Error('Spielbedingungen abgelehnt')
  }
  if(g.world!=='arena'&&track?.profile&&g.player.controller==='character'){
    const profile=track.profile
    const list=solids(profile)
    const slots=Int32Array.from(rules.map(o=>{
      const t=o.trigger!,prop=t.hideProp??t.showProp
      if(!prop)return 0
      const matches=list.filter(c=>c.src===prop)
      if(matches.length!==1||matches[0].shape!=='box'||matches[0].q||matches[0].tilt)
        throw Error('Ein einzelner Forma-Boxcollider wird benötigt · '+prop)
      return (list.indexOf(matches[0])+1)*(t.hideProp?1:-1)
    }))
    if((slots.some(Boolean)||g.combat||g.squad)&&!raw.bind_mission(slots,g.combat||g.squad?patrolMask(profile):new Uint8Array()))
      throw Error('Forma-Bindung abgelehnt')
    const ground=new GroundQueries(profile,()=>raw)
    for(const enemy of g.combat?.enemies??[]){
      for(const key of ['spawn','patrol'] as const){
        const p=enemy[key]
        if(!p)continue
        const marker=track.markers?.find(m=>m.id===(key==='spawn'?enemy.spawnMarker:enemy.patrolMarker))
        if(!marker||marker.kind==='spawn'||marker.position[0]!==p[0]||marker.position[2]!==p[1]||
          !ground.at(marker.position,{mode:'walk',radius:.4,height:1.6}).ok)
          throw Error('Ungültiger Forma-Gegnerpunkt · '+enemy.id)
      }
    }
  }
  if(g.combat) {
    const {weapon,clear,enemies}=g.combat
    const ticks=(ms:number)=>Math.max(1,Math.ceil(raw.tick_rate*ms/1000))
    const data=Float32Array.from(enemies.flatMap(e=>[...e.spawn,...(e.patrol??e.spawn),e.speed,e.sight,e.health,
      e.range,e.damage,ticks(e.cooldownMs),ticks(e.windupMs),e.reward]))
    if(!raw.configure_combat(weapon.range,weapon.damage,ticks(weapon.cooldownMs),clear,data))
      throw Error('Gegnerkonfiguration abgelehnt')
  }
  const npcs=npcPacket(g)
  if(npcs&&!raw.configure_npcs(npcs.exit,npcs.people,npcs.senses))throw Error('NPC-Konfiguration oder Position abgelehnt')
  const k=g.kit
  if(k&&!raw.configure_kit(Uint32Array.of(kitModes.indexOf(k.mode),k.waves,k.ammo,k.meds,k.boosts,+k.doubleJump)))
    throw Error('Ausrüstung abgelehnt')
  return actor
}

export const enemyModes=['guard','patrol','chase','search','return','windup','recover','down','miss'] as const
export function combatStatus(packet:Float32Array,definition:GameDefinition) {
  const combat=definition.combat
  if(!combat)return null
  return {reload:packet[0],target:combat.enemies[packet[1]-1]?.id??null,enemies:combat.enemies.map((e,i)=>{
    const at=2+i*6
    return {id:e.id,x:packet[at],y:packet[2+combat.enemies.length*6+i]??0,z:packet[at+1],health:packet[at+2],mode:enemyModes[packet[at+3]],ticks:packet[at+4],flash:packet[at+5]}
  })}
}
