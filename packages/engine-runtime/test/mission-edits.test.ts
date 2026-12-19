import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission} from '../src/forma-mission.ts'
import {reviseBundle,reviseMission,compareMissions} from '../src/mission-edits.ts'

const idea='Verteidige den Startpunkt in Marea gegen drei Wellen.'
const command='Mach die Gegner aggressiver, füge zwei weitere Wellen hinzu und lass die Mission nachts stattfinden. Behalte meine bisherige Welt.'
const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')

test('Follow-ups compose on the selected version without changing the original',()=>{
  const {plan,steps}=reviseMission(idea,[command,'Eine Welle weniger, 30 Sekunden mehr, 3 Medikits und Regen','Titel „Mittag“'])
  assert.equal(steps[0].worldChange,'')
  assert.equal(plan.kit?.waves,4)
  assert.equal(plan.kit?.meds,3)
  assert.equal(plan.aggression,1)
  assert.equal(plan.seconds,120)
  assert.equal(plan.presentation.look,'night')
  assert.equal(plan.presentation.weather,'rain')
  assert.equal(plan.title,'Mittag')
  assert.equal(reviseMission(idea).plan.kit?.waves,3)
  const trial=reviseMission('Zeitrennen durch drei Tore in Marea',['2 Tore, ohne Doppelsprung, freie Reihenfolge']).plan
  assert.equal(trial.gates,2)
  assert.equal(trial.ordered,false)
  assert.equal(trial.kit?.doubleJump,false)
})

test('Reject incompatible changes and unavailable layouts',()=>{
  for(const text of ['13 Wellen','eine Bank','4 Gegner','-1 Welle','Haus bauen','3 Wellen'])
    assert.throws(()=>reviseMission(idea,[text]),text)
  assert.throws(()=>reviseMission('Sammle zwei Pakete',['Behalte die Welt und füge einen See hinzu']),/widerspricht/)
  assert.throws(()=>reviseMission(idea,Array(33).fill('Nacht')),/32/)
})

test('Same world, changed combat and unchanged cosmetic replays',{skip:!existsSync(worker)},async()=>{
  const rt=await loadNodeRuntime()
  const base=await exportMission(ROOT,'Marea')
  base.options={mode:'prompt',idea}
  const world=await missionWorld(base)
  const before=prepareMission(rt,world,base.options)
  const next=await reviseBundle(base,command)
  assert.equal(next.bundle.files,base.files)
  assert.equal(next.bundle.pin,base.pin)
  assert.equal(base.options.edits,undefined)
  const after=prepareMission(rt,world,JSON.parse(JSON.stringify(next.bundle.options)))
  assert.equal(compareMissions(before,after).worldChanged,false)
  assert.ok(after.definition.combat!.enemies[0].speed!>before.definition.combat!.enemies[0].speed!)
  const day=await reviseBundle(next.bundle,'Mittag')
  const result=prepareMission(rt,world,day.bundle.options)
  assert.equal(compareMissions(after,result).tests,3)
  result.report.tests[0].hash='invalid'
  assert.throws(()=>compareMissions(after,result),/Replay/)
  result.report.tests=[]
  assert.throws(()=>compareMissions(after,result),/Unvollständig/)
  after.report.combatTests=after.report.tests
  assert.throws(()=>compareMissions(after,before),/Alternativer/)
})

test('Forma edits use the previous layout while preserving rules',{skip:!existsSync(worker)},async()=>{
  const idea='Sammle zwei Pakete in einer Welt mit Straße'
  const base=await exportMission(ROOT,reviseMission(idea).plan.worldPrompt)
  base.options={mode:'prompt',idea}
  const edit=await reviseBundle(base,'Füge einen See und eine Bank hinzu und mach es Abend',(prompt,from)=>{
    assert.equal(from,base.pin.manifestHash)
    assert.equal(prompt,'See, Bank')
    return exportMission(ROOT,prompt,90,from)
  })
  assert.notEqual(edit.bundle.pin.manifestHash,base.pin.manifestHash)
  assert.equal(edit.plan.pickups,2)
  assert.deepEqual(Object.keys(edit.bundle).sort(),['files','options','pin'])
  const rt=await loadNodeRuntime()
  const run=prepareMission(rt,await missionWorld(edit.bundle),edit.bundle.options)
  assert.equal(run.report.tests.length,3)
})
