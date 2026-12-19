import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission} from '../src/forma-mission.ts'
import {gameplay} from '../src/gameplay.ts'
import {KERN_VERSION,USE,ABILITY,parseGame,planMission,type GameDefinition,type Story} from '../src/sdk.ts'
const rt=await loadNodeRuntime()
const story:Story={
  slots:[{kind:'global',id:'shared',initial:0,max:1},{kind:'local',id:'temp',initial:0,max:1},{kind:'item',id:'cells',initial:2,max:2}],
  stages:[
    {title:'Start',profile:'normal',rules:[
      {id:'button',on:['switch'],actions:[{op:'add',slot:'shared',value:1},{op:'add',slot:'temp',value:1}]},
      {id:'open',when:[{slot:'temp',min:1}],end:'next'}
    ]},
    {title:'Schutz',profile:'normal',rules:[
      {id:'block',abilityCooldown:2,actions:[{op:'add',slot:'cells',value:-1},{op:'shield',value:1},{op:'power',value:1}]},
      {id:'goal',when:[{slot:'temp',max:0},{slot:'shared',min:1},{slot:'cells',max:0}],after:3,end:'win'}
    ]}
  ]
}
const definition:GameDefinition={version:1,title:'Test',objective:'Schild',world:'arena',seconds:5,resource:'Gold',story,
  player:{controller:'character',camera:'third-person',health:10},objects:[
    {id:'switch',kind:'switch',center:[0,1,0],half:[2,2,2],trigger:{on:'use'}}
  ]}
const cmd=(actions:number)=>({x:0,y:0,actions})
for(const tickRate of [30,60,120] as const)test('Story scope, effects, cooldown, checkpoint and events at '+tickRate,()=>{
  const g=gameplay(rt,KERN_VERSION,definition,{tickRate})
  g.start()
  const first=g.step(cmd(USE))
  assert.deepEqual(first.state.story!.values,{temp:0,shared:1,cells:2})
  assert.deepEqual(first.events.flatMap(e=>e.type==='rule'?[e.id]:[]),['button','open'])
  assert.ok(first.events.some(e=>e.type==='stage'&&e.stage===1))
  assert.equal(g.step(cmd(ABILITY)).state.story!.shield,tickRate)
  const snap=JSON.parse(JSON.stringify(g.save()))
  const other=gameplay(rt,KERN_VERSION,snap.definition,{tickRate},snap)
  try{
    for(const run of [g,other]){
      for(let i=0;i<tickRate*2;i++)run.step(cmd(ABILITY))
      assert.equal(run.state().story!.values.cells,1)
      assert.equal(run.state().story!.power,0)
      run.step()
      assert.equal(run.step(cmd(ABILITY)).state.story!.values.cells,0)
      while(run.status==='running')run.step()
      assert.equal(run.state().phase,'won')
      assert.equal(run.state().tick,3*tickRate+1)
    }
    assert.equal(g.save().hash,other.save().hash)
    g.restart()
    assert.equal(g.state().story!.values.cells,2)
  }finally{g.dispose();other.dispose()}
})
test('Story validation rejects invalid references, excessive timers and a missing exit',()=>{
  for(const change of [
    (s:Story)=>{s.stages[0].rules[0].on=['unknown']},
    (s:Story)=>{s.stages[1].rules[1].when=[{slot:'missing'}]},
    (s:Story)=>{s.stages[1].rules[1].after=20},
    (s:Story)=>{s.stages[1].rules[1].end='next'},
    (s:Story)=>{s.stages[0].rules.pop()},
    (s:Story)=>{s.slots[2].initial=3},
    (s:Story)=>{s.stages[0].rules[0].when=[{slot:'temp',min:1}]},
    (s:Story)=>{s.stages[0].rules[1].id='block'}
  ]){
    const s=structuredClone(story)
    change(s)
    assert.throws(()=>parseGame({...definition,story:s}),/Missionsregel/)
  }
})
const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Rescue mission on a real Forma world wins at three rates with verified replays',{skip:!existsSync(worker)},async()=>{
  const idea='Sammle drei Schlüssel, befreie einen Gefangenen und verteidige ihn anschließend zwei Minuten lang gegen angreifende Gegner.'
  const plan=planMission(idea)
  assert.equal(plan.protect,120)
  assert.equal(plan.pickups,3)
  const world=await missionWorld(await exportMission(ROOT,plan.worldPrompt))
  const result=prepareMission(rt,world,{mode:'prompt',idea})
  assert.equal(result.report.tests.length,3)
  for(const run of result.report.tests)assert.ok(run.ticks>run.hz*120)
})

test('Protect resumes mid-shield and fails if the target is left undefended',()=>{
  const d=structuredClone(definition)
  d.kit={mode:'action',waves:1,ammo:30,meds:0,boosts:0,doubleJump:false}
  d.combat={weapon:{range:4,damage:20,cooldownMs:200},clear:false,enemies:[
    {id:'foe',spawn:[0,-2],speed:1,sight:6,range:3,damage:100,health:10,cooldownMs:300,windupMs:200,reward:1}
  ]}
  d.story!.stages[0].profile='passive'
  d.story!.stages[1].profile='protect'
  const run=gameplay(rt,KERN_VERSION,d)
  run.start()
  run.step(cmd(USE))
  run.step(cmd(ABILITY))
  for(let i=0;i<30;i++)run.step()
  assert.equal(run.state().kit!.base,100)
  const save=run.save()
  const other=gameplay(rt,KERN_VERSION,d,{},save)
  try{
    for(let i=0;i<80;i++)assert.deepEqual(run.step().events,other.step().events)
    assert.equal(run.state().phase,'lost')
    assert.equal(run.state().kit!.base,0)
    assert.equal(run.save().hash,other.save().hash)
  }finally{run.dispose();other.dispose()}
})

test('One-shot triggers remain available until their own stage',()=>{
  const d=structuredClone(definition)
  d.objects[0].trigger={on:'enter'}
  d.story={slots:[],stages:[
    {title:'Warten',profile:'normal',rules:[{id:'delay',after:1,end:'next'}]},
    {title:'Ziel',profile:'normal',rules:[{id:'complete',on:['switch'],end:'win'}]}
  ]}
  const g=gameplay(rt,KERN_VERSION,d)
  g.start()
  for(let i=0;i<60;i++)assert.equal(g.step().state.game!.fired,0)
  assert.equal(g.step().state.phase,'won')
  g.dispose()
})
