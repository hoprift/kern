import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission} from '../src/forma-mission.ts'
import {campBlueprint,inspectBlueprint,type Blueprint} from '../src/sdk.ts'
const camp=campBlueprint('Sammle, rette und verteidige das Lager nachts auf einer schwierigen Insel')
test('blueprint rejects contradictions and arbitrary geometry before export',()=>{
  for(const delta of [{guards:0},{version:2},{world:'unknown'},{duration:0},{features:['Baum']},{spawn:[0,1,0]},
    {objectives:['rescue','defend']},{objectives:['return','collect']},{objectives:['reach','clear','collect']},
    {objectives:['collect','reach','reach','rescue','return','defend']},{seconds:1.5},{objectives:['reach','clear']}]){
    assert.throws(()=>inspectBlueprint({...camp,...delta}),/Spielplan/)
  }
  assert.equal(inspectBlueprint({...camp,world:'Meadow',features:['Bank']}).worldPrompt,'Welt Meadow 2 Zielmarker Bank')
})
const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Forma plans play both strategies and repair short limits without mutating input',{skip:!existsSync(worker)},async()=>{
  const world=await missionWorld(await exportMission(ROOT,'Marea'))
  const rt=await loadNodeRuntime()
  const run=(blueprint:Blueprint)=>prepareMission(rt,world,{blueprint})
  const short={...camp,seconds:1}
  const {report,definition}=run(short)
  assert.equal(short.seconds,1)
  assert.ok(report.changes.length)
  assert.equal(definition.squad?.exit,'camp')
  assert.equal(definition.story?.stages.at(-1)?.night,true)
  assert.equal(report.strategies?.length,6)
  assert.ok(report.strategies![3].ticks<report.strategies![0].ticks)
  assert.deepEqual(run(short).report.strategies,report.strategies)
  for(const objectives of [['reach'],['rescue','return'],['reach','clear'],['collect','reach','survive']] as Blueprint['objectives'][]){
    const timed=objectives.includes('survive')
    const result=run({...camp,objectives,guards:timed||objectives.includes('clear')?1:0,duration:timed?5:0,night:false})
    assert.equal(result.report.strategies?.length,6)
  }
})
