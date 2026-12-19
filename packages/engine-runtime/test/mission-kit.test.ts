import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission} from '../src/forma-mission.ts'
import {planMission} from '../src/mission-plan.ts'
import {buildGame,ATTACK,KIT_ACTION} from '../src/game.ts'
import {parseGame} from '../src/game-definition.ts'
import {GameSession} from '../src/session.ts'
import {bindings,settings} from '../src/controls.ts'

const ideas=[
  "Verteidige den Startpunkt in Marea gegen drei Wellen.",
  "Schleichspiel in Marea. Sammle unentdeckt drei Dokumente.",
  "Zeitrennen im Schnee mit vier Toren, Ausdauer und Doppelsprung in 35 Sekunden.",
  "Survival in der Wüste für 30 Sekunden.",
  "Überlebe zehn Gegnerwellen mit begrenzter Munition in Marea.",
  "Besiege zwei Wachen mit Nahkampf und Fernkampf im Schnee."
]

test('Ability plans, rejected combinations and v1 key migration',()=>{
  assert.deepEqual(ideas.map(i=>planMission(i).kit?.mode),['defense','stealth','trial','survival','waves','action'])
  assert.equal(planMission(ideas[4]).kit?.waves,10)
  assert.equal(planMission('Sammle zwei Pakete in Marea').kit,undefined)
  assert.throws(()=>planMission('Schleichen und Verteidigung in Marea'))
  assert.throws(()=>planMission('Überlebe 13 Wellen'))
  const old={...bindings,attack:'KeyQ'} as Partial<typeof bindings>
  delete old.roll
  delete old.swap
  const keys=settings({version:1,keys:old}).keys
  assert.equal(keys.attack,'KeyQ')
  assert.equal(new Set(Object.values(keys)).size,Object.keys(bindings).length)
})

const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Forma challenges replay at three rates, retain health, alarm and finite ammunition',{skip:!existsSync(worker)},async()=>{
  const rt=await loadNodeRuntime()
  const world=await missionWorld(await exportMission(ROOT,'Marea'))
  for(const idea of [ideas[0],ideas[1],ideas[4],'Überlebe 15 Sekunden in Marea','Zeitrennen mit drei Toren in Marea']){
    const {definition:g,report,replay}=prepareMission(rt,world,{mode:'prompt',idea})
    assert.deepEqual(report.tests.map(t=>t.hz),[60,30,120])
    assert.throws(()=>parseGame({...g,kit:{...g.kit,ammo:-1}}))
    const session=GameSession.replay(rt,replay,world)
    try{
      session.start()
      for(let i=0;i<12000&&!session.finished;i++)session.frame(1/60)
      assert.equal(session.gameStatus()?.phase,'won')
      assert.equal(session.hash,report.tests[0].hash)
      assert.equal(session.divergence,'')
      if(g.kit?.mode==='waves'){
        assert.equal(session.kitStatus()?.wave,10)
        assert.equal(session.kitStatus()?.kills,20)
        assert.ok(session.kitStatus()!.reserve<g.kit.ammo)
      }
      if(g.kit?.mode==='survival')assert.equal(session.gameStatus()?.elapsed,900)
    }finally{session.dispose()}
    if(idea!==ideas[0]&&idea!==ideas[1])continue
    const {engine}=buildGame(rt,g,60,world.layout)
    const raw=engine.raw,state=new Uint32Array(9),kit=new Uint32Array(16)
    try{
      if(g.kit?.mode==='stealth'){
        raw.set_input(0,0,ATTACK)
        raw.step()
        raw.kit_state(kit)
        assert.equal(kit[11],100)
      }else{
        raw.set_input(0,0,KIT_ACTION.swap)
        for(let i=0;i<2400&&!state[0];i++){raw.step();raw.game_state(state)}
        raw.kit_state(kit)
        assert.equal(kit[2],1)
        assert.equal(kit[10],0)
        assert.equal(state[2],100)
      }
      raw.game_state(state)
      assert.equal(state[0],2)
    }finally{engine.dispose()}
  }
})
