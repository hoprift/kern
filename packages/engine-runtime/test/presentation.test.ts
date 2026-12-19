import test from 'node:test'
import assert from 'node:assert/strict'
import {planMission} from '../src/mission-plan.ts'
import {presentationFor,validPresentation} from '../src/presentation.ts'
import {parseGame} from '../src/game-definition.ts'
import {examples} from '../src/game-examples.ts'
import {buildGame} from '../src/game.ts'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'

test('Mission presentation respects explicit time, weather and camera requests',()=>{
  const profile=planMission('Schleichspiel in Marea bei Nacht und Nebel mit zwei Wachen').presentation
  assert.deepEqual(profile,{look:'night',hour:22,weather:'mist',shoulder:true})
  assert.equal(presentationFor('Frostpine Pass').look,'alpine')
  assert.equal(presentationFor('Wüste bei Regen').weather,'rain')
  assert.equal(presentationFor('weite Kamera','defense',true).shoulder,false)
  assert.equal(presentationFor('Sonnenuntergang').look,'sunset')
  for(const p of [null,{...profile,hour:NaN},{...profile,look:'unexpected'},{...profile,weather:'unknown'},{...profile,extra:true}]){
    assert.equal(validPresentation(p),false)
    assert.throws(()=>parseGame({...examples.vault,presentation:p}),/Darstellungsprofil/)
  }
})

test('Visual profiles keep the game state identical',async()=>{
  const rt=await loadNodeRuntime()
  const run=(idea?:string)=>{
    const g=idea?{...examples.vault,presentation:presentationFor(idea)}:examples.vault
    const {engine}=buildGame(rt,g,60)
    try{
      engine.raw.set_input(0,1,16)
      for(let i=0;i<120;i++)engine.raw.step()
      return engine.raw.state_hash()
    }finally{engine.dispose()}
  }
  assert.equal(run('Nacht bei Regen'),run())
})
