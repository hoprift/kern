import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {formaTrackFor} from '../../../tools/engine-ops.ts'
import {parseGame,type GameDefinition} from '../src/game-definition.ts'
import {examples} from '../src/game-examples.ts'
import {buildGame,USE} from '../src/game.ts'
import {encodeMeta,runReplay} from '../src/replay.ts'
import type {TrackLayout} from '../src/track.ts'

const rt=await loadNodeRuntime()
function play(g:GameDefinition,hz:number,track?:TrackLayout,avoid=true) {
  const {engine,characterId}=buildGame(rt,g,hz,track)
  const r=engine.raw,s=new Uint32Array(9)
  try {
    r.start_recording(encodeMeta({format:'engine-replay',version:1,scene:'game',tickRate:hz,game:g,
      world:track?g.world:undefined}),30)
    for(let i=0;i<8*hz&&!s[0];i++){
      const side=g===examples.parkour&&avoid&&i<hz*.75
      if(g===examples.vault&&i===5*hz) {
        assert.equal(s[7],8)
        assert.equal(s[4],3)
        assert.ok(r.entity_info(characterId!)[2]>-16)
      }
      r.set_input(side?1:0,side?0:1,s[7]&&i>=5*hz?USE:0)
      r.step()
      r.game_state(s)
    }
    const before=[...s]
    r.step()
    r.game_state(s)
    assert.deepEqual([...s],before)
    const result=runReplay(rt,r.stop_recording(),track)
    assert.ok(result.ok,JSON.stringify(result))
    return [...s]
  } finally {engine.dispose()}
}

for(const hz of [30,60,120]) test('Game definitions play and replay at '+hz+' Hz',()=>{
  const sprint=play(examples.sprint,hz)
  assert.equal(sprint[0],1)
  assert.equal(sprint[3],300)
  const vault=play(examples.vault,hz)
  assert.equal(vault[0],1)
  assert.deepEqual(vault.slice(3,6),[80,0,31])
  const parkour=play(examples.parkour,hz)
  assert.equal(parkour[0],1)
  assert.equal(parkour[2],3)
})

test('Damage, respawn and time limit',()=>{
  const dead=play(examples.parkour,60,undefined,false)
  assert.equal(dead[0],2)
  assert.equal(dead[2],0)
  assert.deepEqual(play({...examples.sprint,seconds:1},60).slice(0,2),[3,60])
})

test('Game definition errors identify invalid objects and conditions',()=>{
  const g=examples.vault
  assert.throws(()=>parseGame({...g,version:2}),/version/)
  assert.throws(()=>parseGame({...g,objects:[...g.objects,g.objects[0]]}),/id/)
  const bad=structuredClone(g)
  bad.objects[0].trigger!.cost=3
  assert.throws(()=>parseGame(bad),/rot/)
  assert.throws(()=>parseGame({...g,objects:g.objects.slice(1)}),/konsole/)
  assert.throws(()=>parseGame({...g,objects:g.objects.filter(o=>o.kind!=='door')}),/tuer/)
  assert.throws(()=>parseGame({...g,objects:g.objects.slice(0,-1)}),/Sieg/)
})

test('Forma spawn marker and replay',async()=>{
  const world='sh-momiji@4',track=await formaTrackFor(world)
  assert.ok(track)
  const marker=track.markers?.find(m=>m.kind==='spawn')?.id
  assert.ok(marker)
  const g:GameDefinition={...examples.sprint,world,objects:[{id:'ziel',kind:'finish',marker,half:[3,3,3],trigger:{on:'enter',end:'win'}}]}
  assert.equal(play(g,60,track)[0],1)
  g.objects[0].marker='unknown'
  assert.throws(()=>buildGame(rt,g,60,track),/Marker/)
})
