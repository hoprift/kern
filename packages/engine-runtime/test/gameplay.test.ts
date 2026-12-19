import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {gameplay,type MarkerGame} from '../src/gameplay.ts'
import {KERN_VERSION,USE,ATTACK,parseGame,type GameDefinition} from '../src/sdk.ts'
import {GameSession} from '../src/session.ts'

const rt=await loadNodeRuntime()
const box={center:[0,1,0] as [number,number,number],half:[3,3,3] as [number,number,number]}
const definition:GameDefinition={version:1,title:'Tor',objective:'Schalter betätigen',world:'arena',seconds:2,resource:'Gold',
  player:{controller:'character',camera:'third-person',health:10},objects:[
    {...box,id:'outside',kind:'switch',center:[10,1,0],trigger:{on:'enter'}},
    {...box,id:'lever',kind:'switch',trigger:{on:'use',health:-1,points:5,once:false}},
    {...box,id:'exit',kind:'finish',trigger:{on:'enter',anyOf:['outside','lever'],minHealth:9,minScore:5,end:'win'}}
  ]}
const press={x:0,y:0,actions:USE}
const play=(d:GameDefinition=definition)=>gameplay(rt,KERN_VERSION,d)
for(const tickRate of [30,60,120] as const)test('Simultaneous activation, delta and win at '+tickRate,()=>{
  const game=gameplay(rt,KERN_VERSION,definition,{tickRate})
  try{
    assert.equal(game.step().state.tick,0)
    game.start()
    const frame=game.step(press)
    assert.equal(frame.state.phase,'won')
    assert.deepEqual(frame.events.flatMap(e=>e.type==='trigger'?[e.id]:[]),['lever','exit'])
    assert.equal(frame.events.at(-1)?.type,'finished')
    assert.ok(frame.events.some(e=>e.type==='health'&&e.after===9))
    assert.deepEqual(game.step().events,[])
    assert.throws(()=>game.start())
    const save=game.save()
    const restored=gameplay(rt,KERN_VERSION,save.definition,{tickRate},save)
    assert.deepEqual(restored.state(),game.state())
    restored.dispose()
    game.restart()
    assert.equal(game.state().tick,0)
    assert.equal(game.status,'paused')
  }finally{game.dispose()}
  assert.throws(()=>game.restart())
})
test('Repeatable conditions, independent continuation and input edge after reload',()=>{
  const d=structuredClone(definition)
  d.objects[2].trigger!.minHealth=10
  const g=play(d)
  g.start()
  assert.equal(g.step(press).state.phase,'running')
  const save=JSON.parse(JSON.stringify(g.save()))
  const copy=gameplay(rt,KERN_VERSION,save.definition,{},save)
  try{
    for(const run of [g,copy]){
      assert.equal(run.step(press).state.score,5)
      run.step()
      assert.ok(run.step(press).events.some(e=>e.type==='trigger'&&e.id==='lever'))
      assert.equal(run.state().score,10)
      run.pause()
      assert.equal(run.step().state.tick,4)
    }
    assert.deepEqual(copy.save(),g.save())
    assert.throws(()=>copy.step({...press,x:NaN}))
    for(const invalid of [{version:2},{kern:'0.1'},{hash:'bad'},{tick:2},{runs:[[1,0,0,0]]},{runs:[[999999999,0,0,0]]}])
      assert.throws(()=>gameplay(rt,KERN_VERSION,d,{},{...save,...invalid}))
  }finally{g.dispose();copy.dispose()}
})
test('Trigger constraints validated and replayed by the existing SDK',()=>{
  for(const cond of [{anyOf:[]},{anyOf:['exit']},{anyOf:['missing']},{minHealth:11}]){
    const d=structuredClone(definition)
    Object.assign(d.objects[2].trigger!,cond)
    assert.throws(()=>parseGame(d))
  }
  const game=GameSession.game(rt,definition)
  game.record();game.start();game.frame(1/60,press)
  const replay=GameSession.replay(rt,game.save())
  replay.start();replay.frame(1/60)
  assert.equal(replay.hash,game.hash)
  replay.dispose();game.dispose()
})
test('Vehicle timeout emits one end event',()=>{
  const d=structuredClone(definition)
  d.player={controller:'vehicle',health:10,camera:'vehicle.chase'}
  const g=play(d)
  g.start()
  assert.ok(g.state().vehicle)
  for(let i=0;i<119;i++)g.step()
  assert.equal(g.step().events.at(-1)?.type,'finished')
  assert.equal(g.state().phase,'timeout')
  assert.equal(g.save().runs.length,1)
  g.dispose()
})
const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Existing Studio round and modern defense share the same verified Marea export',{skip:!existsSync(worker)},async()=>{
  const bundle=await exportMission(ROOT,'Marea')
  const world=await missionWorld(bundle)
  const marker:MarkerGame={schema:1,game:'markerRound',kern:'0.21.0',pin:bundle.pin,spawn:'start',goals:['gate1','gate2','gate3'],seconds:60}
  assert.throws(()=>gameplay(rt,KERN_VERSION,{...marker,goals:['missing']},{world}))
  assert.throws(()=>gameplay(rt,KERN_VERSION,marker,{world:{...world,revision:'other'}}))
  const {prepareMission}=await import('../src/forma-mission.ts')
  const modern=prepareMission(rt,world,{mode:'prompt',idea:'Verteidige den Startpunkt in Marea gegen drei Wellen.'}).definition
  for(const d of [marker,modern]){
    const g=gameplay(rt,KERN_VERSION,d,{world})
    g.start()
    const input={x:0,y:0,actions:d===marker?0:ATTACK}
    for(let i=0;i<80;i++)g.step(input)
    const save=g.save()
    const copy=gameplay(rt,KERN_VERSION,save.definition,{world},save)
    try{
      assert.ok(d===marker?copy.state().round:copy.state().kit)
      for(let i=0;i<30;i++)assert.deepEqual(copy.step(input).events,g.step(input).events)
      assert.deepEqual(copy.state(),g.state())
      assert.equal(copy.save().hash,g.save().hash)
      if(d===modern){
        let switched=false
        for(let i=0;i<600&&g.status==='running';i++){
          const {events}=g.step(input)
          if(events.some(e=>e.type==='wave')){
            assert.ok(events.some(e=>e.type==='enemyDown'))
            switched=true
          }
        }
        assert.ok(switched)
      }
    }finally{g.dispose();copy.dispose()}
  }
})
