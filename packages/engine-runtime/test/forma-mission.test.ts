import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission,markerMission} from '../src/forma-mission.ts'
import {formaTrackFor,formaWorlds} from '../../../tools/engine-ops.ts'
import {gameObjects,parseGame} from '../src/game-definition.ts'
import {GameSession} from '../src/session.ts'

test('Missing Forma goals are rejected, without fallback placements',async()=>{
  const revision=formaWorlds().find(s=>s.startsWith('sh-momiji@4#'))!
  const layout=await formaTrackFor(revision)
  assert.ok(layout)
  assert.throws(()=>markerMission({revision,layout:{...layout,markers:layout.markers?.filter(m=>m.id==='spawn-a')}}),/Zielmarker/)
  assert.throws(()=>markerMission({revision:'sh-momiji@4',layout}),/Profil/)
})

const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Forma worker, mission, alternate route, packet integrity and SDK replay',{skip:!existsSync(worker)},async()=>{
  const rt=await loadNodeRuntime()
  const bundle=await exportMission(ROOT,'Frostpine Pass')
  assert.deepEqual(Object.keys(bundle).sort(),['files','options','pin'])
  const world=await missionWorld(bundle)
  const before=structuredClone(world.layout.markers)
  const {definition,report,replay}=prepareMission(rt,world,bundle.options)
  assert.deepEqual(report.tests.map(t=>t.hz),[60,30,120])
  assert.equal(report.bypass,true)
  assert.deepEqual(before,world.layout.markers)
  assert.ok(definition.objects.every(o=>o.marker&&!o.center&&!o.trigger?.open))
  assert.ok(definition.objects.every(o=>before?.some(m=>m.id===o.marker&&m.kind==='goal')))
  const session=GameSession.replay(rt,replay,world)
  try {
    session.start()
    for(let i=0;i<2000&&!session.finished;i++)session.frame(1/60)
    assert.equal(session.gameStatus()?.phase,'won')
    assert.equal(session.divergence,'')
    assert.equal(session.hash,report.tests[0].hash)
  }finally{session.dispose()}
  const raid=prepareMission(rt,world,{mode:'infiltration',barrier:'object28'})
  assert.deepEqual(raid.report.tests.map(t=>t.score),[170,170,170])
  assert.deepEqual(raid.report.combatTests.map(t=>[t.hz,t.score]),[[60,450],[30,450],[120,450]])
  const battle=GameSession.replay(rt,raid.combatReplay!,world)
  try {
    battle.start()
    for(let i=0;i<2000&&!battle.finished;i++)battle.frame(1/60)
    assert.equal(battle.gameStatus()?.phase,'won')
    assert.equal(battle.divergence,'')
    assert.equal(battle.hash,raid.report.combatTests[0].hash)
  }finally{battle.dispose()}
  const loot=structuredClone(raid.definition)
  delete loot.objects[0].marker
  loot.objects[0].prop='object28'
  assert.deepEqual(gameObjects(parseGame(loot),world.layout)[0].center,world.layout.profile!.colliders.find(c=>c.src==='object28')!.c)
  assert.throws(()=>prepareMission(rt,world,{mode:'infiltration',guards:[{spawn:'missing'}]}),/Wachpunkt/)
  assert.throws(()=>prepareMission(rt,world,{mode:'infiltration',barrier:'missing'}),/Boxcollider/)
  assert.throws(()=>prepareMission(rt,world,{mode:'infiltration',seconds:1}),/Zeitlimit/)
  const unordered=prepareMission(rt,world,{target:2,ordered:false})
  assert.equal(unordered.report.tests[0].score,2)
  assert.throws(()=>prepareMission(rt,world,{seconds:1}),/Zeitlimit/)
  assert.throws(()=>markerMission(world,{target:99}),/Zielanzahl/)
  const invalid=structuredClone(world)
  invalid.layout.markers![0].position[1]+=5
  assert.throws(()=>prepareMission(rt,invalid),/Forma-Marker/)
  bundle.files['markers.json']='e30='
  await assert.rejects(missionWorld(bundle))
})
