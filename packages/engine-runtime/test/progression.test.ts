import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission} from '../src/forma-mission.ts'
import {gameplay} from '../src/gameplay.ts'
import {KERN_VERSION,PROGRESSION_ACTION as action,USE,parseGame,type GameDefinition,campBlueprint,inspectBlueprint} from '../src/sdk.ts'
const rt=await loadNodeRuntime()
const definition:GameDefinition={version:1,title:'Handel',objective:'Sammeln',world:'arena',seconds:45,resource:'Metall',
  player:{controller:'character',camera:'third-person',health:100},
  objects:[{id:'ore',kind:'switch',center:[0,1,0],half:[1,2,1],trigger:{on:'use',once:false}}],
  story:{slots:[],progression:{sources:['ore'],price:2,levelXp:10},stages:[
    {title:'Markt',profile:'normal',rules:[{id:'end',after:40,end:'win'}]}
  ]}}
test('atomic inventory, rising edges, skill cooldown and restoration',()=>{
  const game=gameplay(rt,KERN_VERSION,definition)
  try{
    game.start()
    const step=(actions:number)=>game.step({x:0,y:0,actions})
    assert.equal(step(action.ability).state.story!.shield,0)
    const loot=step(USE)
    assert.equal(loot.state.story!.inventory!.scrap,3)
    assert.ok(loot.events.some(e=>e.type==='value'&&e.id==='level'))
    assert.equal(step(action.sell).state.story!.inventory!.coins,5)
    assert.equal(step(action.sell).state.story!.inventory!.coins,5)
    assert.equal(step(USE).state.story!.inventory!.xp,10)
    assert.equal(step(action.buy).state.story!.inventory!.herbs,2)
    assert.equal(step(action.craft).state.story!.inventory!.tonics,1)
    assert.equal(step(action.weapon).state.story!.inventory!.scrap,1)
    assert.equal(step(action.drink).state.story!.inventory!.tonics,1)
    assert.equal(step(action.ability).state.story!.shield,180)
    step(0)
    assert.equal(step(action.ability).state.story!.shield,178)
    const save=game.save()
    const restored=gameplay(rt,KERN_VERSION,definition,{},save)
    try{
      assert.deepEqual(restored.state().story,game.state().story)
      assert.equal(restored.save().hash,save.hash)
    }finally{restored.dispose()}
  }finally{game.dispose()}
})
test('invalid economy parameters fail before simulation',()=>{
  for(const delta of [{sources:['missing']},{price:0},{levelXp:31},{sources:['ore','ore']}]){
    const game=structuredClone(definition)
    Object.assign(game.story!.progression!,delta)
    assert.throws(()=>parseGame(game))
  }
  assert.throws(()=>inspectBlueprint({...campBlueprint('Sammle, rette und verteidige'),progression:true,objectives:['reach','return','defend']}))
})
const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Forma balance checks both gear paths and an unassisted run',{skip:!existsSync(worker)},async()=>{
  const world=await missionWorld(await exportMission(ROOT,'Marea'))
  const blueprint=campBlueprint('Sammle, rette und verteidige eine Insel mit Crafting')
  const {report}=prepareMission(rt,world,{blueprint})
  const {baseline,builds}=report.balance!
  assert.equal(baseline.inventory!.weapon+baseline.inventory!.armor,0)
  assert.equal(builds.length,6)
  for(const [i,b] of builds.entries()){
    assert.ok(b.inventory![i<3?'weapon':'armor']>0)
    assert.ok(b.actions!.includes('craft')&&b.actions!.includes('buy')&&b.actions!.includes('ability'))
    assert.ok(b.inventory!.defeated>0)
  }
})
