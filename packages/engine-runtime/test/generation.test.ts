import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {planGame,checkPlan,generateGame} from '../src/game-plan.ts'
import {prepareGame,playtest} from '../src/game-playtest.ts'

const rt=await loadNodeRuntime()
const prompt='Erstelle ein futuristisches Spiel, in dem ich drei Energiekerne sammeln muss, während mich fünf Roboter verfolgen. Anschließend muss ich innerhalb von 90 Sekunden das Ausgangstor erreichen.'

test('Prompt -> plan -> verified escape, no enemy kills',()=>{
  const report=prepareGame(rt,prompt)
  assert.ok(report.ok)
  assert.equal(report.plan.pickups,3)
  assert.equal(report.plan.enemies,5)
  assert.equal(report.plan.seconds,90)
  assert.equal(report.plan.defeatAll,false)
  assert.equal(report.definition.combat?.enemies.length,5)
  assert.equal(report.definition.objects.at(-1)?.trigger?.cost,3)
  const {tests}=report.attempts.at(-1)!
  assert.deepEqual(tests.map(t=>t.hz),[60,30,120])
  assert.ok(tests.every(t=>t.replay&&t.outcome==='won'&&t.score===175))
  assert.deepEqual(prepareGame(rt,report.plan),report)
})

test('Supported missions include character and vehicle controls',()=>{
  for(const s of ['Sammle vier Kristalle und öffne eine Tür','Sammle drei Münzen und meide zwei Lavafelder',
    'Besiege fünf Roboter','Collect 2 keys and open a door in 45 seconds','Autorennen mit 6 Toren']){
    assert.ok(prepareGame(rt,s).ok,s)
  }
  assert.equal(planGame('Entkomme 3 Gegnern in einer Minute').seconds,60)
  assert.equal(planGame('Sammle zwei Schlüssel ohne Gegner').enemies,0)
})

test('Corrections preserve the requested race deadline and count',()=>{
  const report=prepareGame(rt,'Autorennen mit fünf Checkpoints in 3 Sekunden')
  assert.ok(report.ok)
  assert.equal(report.attempts[0].tests[0].outcome,'timeout')
  assert.match(report.attempts[0].change!,/verkürzt/)
  assert.equal(report.definition.seconds,3)
  assert.equal(report.definition.objects.filter(o=>o.trigger).length,5)
  assert.equal(report.attempts.at(-1)!.tests.length,3)
})

test('Blocked routes and impossible limits fail without a false victory',()=>{
  const g=generateGame(planGame('Sammle drei Münzen'))
  g.objects.push({id:'block',kind:'wall',center:[0,1,-2],half:[5.6,1,.25]})
  assert.equal(playtest(rt,g).outcome,'stuck')
  const report=prepareGame(rt,'Sammle drei Sterne in 1 Sekunde')
  assert.equal(report.ok,false)
  assert.ok(report.attempts.length<=4)
  assert.equal(report.definition.seconds,1)
  assert.equal(report.attempts.at(-1)!.tests[0].outcome,'timeout')
})

test('Combat losses trigger tuning without removing opponents',()=>{
  const report=prepareGame(rt,'Besiege 5 Roboter schwer')
  assert.equal(report.attempts[0].tests[0].outcome,'lost')
  assert.match(report.attempts[0].change!,/Gegnerschaden/)
  assert.equal(report.definition.combat?.enemies.length,5)
  assert.ok(report.definition.combat?.clear)
  assert.ok(report.ok)
})

test('Invalid and incompatible plans are rejected',()=>{
  for(const s of ['','Text ohne Spielziel','99 Roboter','Autorennen mit 5 Robotern','3 Sterne und 4 Schlüssel','Multiplayer mit Robotern','-1 Gegner','Zwei Türen'])
    assert.throws(()=>planGame(s),Error,s)
  const plan=planGame(prompt)
  assert.throws(()=>checkPlan({...plan,extra:1}))
  assert.throws(()=>checkPlan({...plan,pickups:NaN}))
  assert.throws(()=>checkPlan({...plan,mode:'race'}))
})
