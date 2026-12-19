import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {loadNodeRuntime,ROOT} from '../../../tools/node-runtime.ts'
import {exportMission,missionWorld} from '../../../tools/forma-mission.ts'
import {prepareMission} from '../src/forma-mission.ts'
import {gameplay} from '../src/gameplay.ts'
import {KERN_VERSION,USE,ATTACK,CHARACTER_ACTION,parseGame,planMission,type GameDefinition,type Enemy} from '../src/sdk.ts'
const rt=await loadNodeRuntime()
const base:GameDefinition={version:1,title:'Tor',objective:'Zurück',world:'arena',seconds:20,resource:'Personen',
  player:{controller:'character',camera:'third-person',health:100},
  objects:[
    {id:'meet',kind:'switch',center:[0,1,0],half:[1,2,1],trigger:{on:'use'}},
    {id:'exit',kind:'finish',center:[0,1,-10],half:[1,2,1],trigger:{on:'use',end:'win'}}
  ],
  squad:{people:[{id:'ally',at:'meet',join:'meet',faction:'neutral',health:100,speed:2}],exit:'exit'}
}
const cmd=(actions:number,y=0)=>({x:0,y,actions})
function guard(id:string,x:number,z:number,yaw:number,group=1):Enemy{
  return {id,spawn:[x,z],health:50,range:1.5,damage:5,cooldownMs:400,windupMs:200,speed:2,reward:50,sight:10,
    awareness:{yaw,fov:90,hearing:6,group}}
}
function guards(...enemies:Enemy[]):GameDefinition{
  const d=structuredClone(base)
  delete d.squad
  d.combat={weapon:{range:2,damage:5,cooldownMs:400},clear:false,enemies}
  return d
}
test('Vision, proximity, quiet movement, noise and isolated squad alerts',()=>{
  const d=guards(guard('one',0,-4,0),guard('two',6,-4,Math.PI),guard('three',-6,-4,Math.PI,2))
  const g=gameplay(rt,KERN_VERSION,d)
  try{
    g.start()
    const first=g.step()
    assert.deepEqual(first.state.npcs!.guards.map(a=>a.cue),['seen','alerted','none'])
    assert.equal(first.events.filter(e=>e.type==='perception').length,2)
    assert.equal(first.state.combat!.enemies[1].mode,'search')
    assert.equal(first.state.combat!.enemies[2].mode,'guard')
  }finally{g.dispose()}
  const game=gameplay(rt,KERN_VERSION,guards(guard('rear',0,-4,Math.PI)))
  try{
    game.start()
    assert.equal(game.step(cmd(CHARACTER_ACTION.crouch,1)).state.npcs!.guards[0].cue,'none')
    assert.equal(game.step(cmd(ATTACK)).state.npcs!.guards[0].cue,'heard')
    assert.equal(game.step().state.npcs!.guards[0].cue,'seen')
  }finally{game.dispose()}
})
test('Walls break line of sight and companions retreat from danger',()=>{
  const d=guards(guard('one',0,-4,0))
  d.objects.push({id:'screen',kind:'wall',center:[0,1,-2],half:[1,1,.2]})
  const g=gameplay(rt,KERN_VERSION,d)
  g.start()
  assert.equal(g.step().state.npcs!.guards[0].cue,'none')
  g.dispose()
  d.objects.pop()
  d.squad=structuredClone(base.squad)
  const team=gameplay(rt,KERN_VERSION,d)
  team.start()
  team.step(cmd(USE))
  const p=team.step().state.npcs!.people[0]
  assert.equal(p.mode,'flee')
  assert.ok(p.z>0)
  team.dispose()
})
for(const tickRate of [30,60,120] as const)test('Escort blocks early win and restores exactly at '+tickRate,()=>{
  const game=gameplay(rt,KERN_VERSION,base,{tickRate})
  game.start()
  assert.equal(game.state().npcs!.people[0].mode,'wait')
  const join=game.step(cmd(USE))
  assert.ok(join.events.some(e=>e.type==='npc'&&e.faction==='ally'))
  for(let i=0;i<tickRate*2.5;i++)game.step(cmd(CHARACTER_ACTION.directional,1))
  assert.ok(game.state().game!.inside&2)
  assert.equal(game.step(cmd(USE)).state.phase,'running')
  const save=JSON.parse(JSON.stringify(game.save()))
  const copy=gameplay(rt,KERN_VERSION,save.definition,{tickRate},save)
  try{
    for(let i=0;i<tickRate*4&&game.status==='running';i++){
      const input=cmd(i%2?USE:0)
      assert.deepEqual(game.step(input).events,copy.step(input).events)
    }
    assert.equal(game.state().npcs!.people[0].mode,'safe')
    assert.equal(game.state().phase,'won')
    assert.equal(game.save().hash,copy.save().hash)
    game.restart()
    assert.equal(game.state().npcs!.people[0].faction,'neutral')
  }finally{game.dispose();copy.dispose()}
})
test('Reject missing, circular and malformed NPC bindings',()=>{
  for(const patch of [{at:'bad'},{join:'exit'},{id:'meet'},{speed:0},{health:-1},{join:undefined}]){
    const d=structuredClone(base)
    Object.assign(d.squad!.people[0],patch)
    assert.throws(()=>parseGame(d),/NPC/)
  }
  const d=guards(guard('a',0,-3,NaN))
  assert.throws(()=>parseGame(d),/NPC/)
})
const worker=resolve(process.env.FORMA_ROOT||resolve(ROOT,'../agent-threejs-os'),'tools/studio-account.ts')
test('Marea group returns to the Forma spawn at all three tick rates',{skip:!existsSync(worker)},async()=>{
  const idea='Befreie drei Gefangene aus einem bewachten Hafen. Sie sollen mir folgen, bei Gefahr Schutz suchen und gemeinsam mit mir den Evakuierungspunkt erreichen.'
  const plan=planMission(idea)
  assert.equal(plan.escort,true)
  const world=await missionWorld(await exportMission(ROOT,plan.worldPrompt))
  const m=prepareMission(rt,world,{mode:'prompt',idea})
  assert.equal(m.definition.squad!.people.length,3)
  assert.equal(m.definition.objects.at(-1)?.marker,'start')
  assert.deepEqual(m.report.tests.map(r=>r.hz),[60,30,120])
})
