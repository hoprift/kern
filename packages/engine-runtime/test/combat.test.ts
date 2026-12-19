import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {examples} from '../src/game-examples.ts'
import {parseGame,type GameDefinition} from '../src/game-definition.ts'
import {ATTACK,USE,buildGame,combatStatus} from '../src/game.ts'
import {encodeMeta,runReplay} from '../src/replay.ts'

const rt=await loadNodeRuntime()
function arena(g:GameDefinition,hz=60){
  const {engine}=buildGame(rt,g,hz)
  const raw=engine.raw
  const s=new Uint32Array(9),p=new Float32Array(2+g.combat!.enemies.length*6)
  function step(n:number,actions=0,y=0){
    raw.set_input(0,y,actions)
    for(let i=0;i<n;i++)raw.step()
    assert.ok(raw.game_state(s))
    assert.ok(raw.combat_state(p))
    return combatStatus(p,g)!
  }
  return {engine,raw,s,step}
}

for(const hz of [30,60,120]) test('Combat and replay at '+hz+' Hz',()=>{
  const g=examples.sentinels
  const {engine,raw,s,step}=arena(g,hz)
  try {
    raw.start_recording(encodeMeta({format:'engine-replay',version:1,game:g,scene:'game',tickRate:hz}),30)
    assert.deepEqual(step(1).enemies.map(e=>e.mode),['chase','patrol','guard'])
    assert.equal(step(hz,ATTACK).enemies[0].mode,'down')
    assert.ok(step(6*hz,ATTACK,1).enemies.every(e=>e.mode==='down'))
    assert.equal(s[0],1)
    assert.equal(s[3],350)
    assert.equal(s[2],70)
    const result=runReplay(rt,raw.stop_recording())
    assert.ok(result.ok,JSON.stringify(result))
  } finally {engine.dispose()}
})

test('Sight, attack cooldown, closed door and opening via use',()=>{
  const g=structuredClone(examples.sentinels)
  const c=g.combat!
  c.enemies=[{...c.enemies[0],spawn:[0,-4],patrol:[0,-4]}]
  g.objects.push({id:'door',kind:'door',center:[0,1,-2],half:[2,1,.1]},
    {id:'open',kind:'switch',center:[0,1,0],half:[1,2,1],trigger:{on:'use',open:'door'}})
  const {engine,step,s}=arena(g)
  try {
    assert.equal(step(100,ATTACK).enemies[0].mode,'guard')
    assert.equal(step(1,USE|ATTACK).enemies[0].health,60)
    assert.equal(step(1,ATTACK).enemies[0].health,40)
    assert.equal(step(21,ATTACK).enemies[0].health,40)
    assert.equal(step(1,ATTACK).enemies[0].health,20)
    assert.equal(step(250,ATTACK).enemies[0].health,0)
    assert.equal(s[3],50)
  } finally {engine.dispose()}
})

test('Dodge an announced attack, lose without input and lock the exit',()=>{
  const g=structuredClone(examples.sentinels)
  g.objects.at(-1)!.center=[0,1,0]
  const {engine,s,step}=arena(g)
  try {
    assert.equal(step(116).enemies[0].mode,'windup')
    assert.equal(s[0],0)
    assert.equal(step(42,0,-1).enemies[0].mode,'miss')
    assert.equal(s[2],100)
    step(1200)
    assert.equal(s[0],2)
    assert.equal(s[2],0)
  } finally {engine.dispose()}
})

test('Invalid combat definitions fail before creating a world',()=>{
  const g=structuredClone(examples.sentinels),e=g.combat!.enemies[0]
  e.spawn=[-3,-9]
  assert.throws(()=>parseGame(g),/cover-a/)
  e.spawn=[0,-3]
  e.id='exit'
  assert.throws(()=>parseGame(g),/id/)
  e.id='test'
  e.windupMs=0
  assert.throws(()=>parseGame(g),/windupMs/)
})
