import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission} from '../src/forma-mission.ts'
import {planMission} from '../src/mission-plan.ts'

const coast='Sammle drei gestohlene Gegenstände in einer mediterranen Küstenstadt, weiche zwei Wachen aus und entkomme zum Hafen.'
const attack='Frostpine Pass, schwer. Besiege drei Wachen in 1 Sekunde.'
const alternative='Sammle zwei Artefakte oder besiege zwei Wachen in der Wüste.'
const sprint='Leichter Ziellauf mit vier Toren in einer Welt mit See und Straße.'

test('Prompt separates Forma requirements from mission rules',()=>{
  const p=planMission(coast)
  assert.equal(p.worldPrompt,'Marea')
  assert.equal(p.pickups,3)
  assert.equal(p.guards,2)
  assert.equal(p.clear,false)
  assert.equal(planMission(alternative).either,true)
  assert.equal(planMission(attack).seconds,1)
  assert.equal(planMission(sprint).gates,4)
  assert.equal(planMission('Sammle zwei Pakete in Marea ohne Gegner').guards,0)
  assert.throws(()=>planMission('Sammle vier Sterne in Marea'),/drei Zielmarker/)
  assert.throws(()=>planMission('Multiplayer mit zwei Gegnern'))
  assert.throws(()=>planMission('Racing mit zwei Wachen'))
  assert.throws(()=>planMission(''))
})

const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Mission plans preserve world pins, verify distinct endings and retest repairs',{skip:!existsSync(worker)},async()=>{
  const rt=await loadNodeRuntime()
  for(const idea of [coast,attack,alternative,sprint,'Sammle fünf Kristalle und fliehe vor fünf Wachen im Schnee. Schwer.',
    'Sammle zwei Münzen und besiege zwei Wachen im Schnee.','Sammle zwei Pakete in Marea ohne Gegner.']){
    const plan=planMission(idea)
    const bundle=await exportMission(ROOT,plan.worldPrompt)
    const world=await missionWorld(bundle)
    const before=structuredClone(world.layout.markers)
    const options={...bundle.options,idea,mode:'prompt' as const}
    const {report,definition:g,combatReplay}=prepareMission(rt,world,options)
    assert.equal(g.world,world.revision)
    assert.deepEqual(before,world.layout.markers)
    assert.ok(g.objects.every(o=>o.marker&&!o.center))
    assert.equal(g.objects.filter(o=>o.kind==='pickup').length,plan.pickups)
    assert.equal(g.combat?.enemies.length??0,plan.guards)
    assert.equal(g.combat?.clear??false,plan.clear)
    assert.deepEqual(report.tests.map(t=>t.hz),[60,30,120])
    assert.equal(!!combatReplay,plan.either)
    assert.equal(report.combatTests.length,plan.either?3:0)
    if(idea===attack){
      assert.ok(g.seconds>1&&report.changes.length)
      assert.deepEqual(prepareMission(rt,world,options).report,report)
    }
    if(plan.guards===5)assert.ok(report.damage!<32&&report.health>=10)
    if(idea===coast)assert.throws(()=>prepareMission(rt,world,{...options,idea:'Sammle fünf Münzen im Schnee'}),/Zu wenige/)
  }
})
