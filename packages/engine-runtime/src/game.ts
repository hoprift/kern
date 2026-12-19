import {EngineBridge,type EngineRuntime} from './engine-bridge.ts'
import {gameObjects,parseGame,type GameDefinition} from './game-definition.ts'
import {MATERIAL_SETUP,setupRacing,type TrackLayout} from './track.ts'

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
    if(!raw.add_static_box(0,-.5,0,80,.5,80,0)) throw Error('Boden fehlt')
    actor=raw.spawn_character(x,y,z,Math.PI,[])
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
  if(!actor||!raw.configure_game(actor,Math.round(raw.tick_rate*g.seconds),g.player.health,bounds,words))
    throw Error('Spielaufbau abgelehnt')
  return actor
}
