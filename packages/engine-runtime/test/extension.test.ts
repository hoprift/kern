import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {teamMatch,type MatchRules} from '../src/team.ts'
import {checkExperience,fixedView,bindZones,GRIP_ACTION} from '../src/experience.ts'
import {gameplay} from '../src/gameplay.ts'
import {blueprintFromPrompt,KERN_VERSION,USE,type GameDefinition} from '../src/sdk.ts'
const rt=await loadNodeRuntime()
function rules(mode:MatchRules['mode']):MatchRules{return {mode,limit:10,target:2,teamA:1,teamB:6}}
test('authoritative match, contested zones and reconnect',()=>{
  const game=teamMatch(rt,rules('hill'))
  game.step({hill:3})
  assert.equal(game.status().a,0)
  game.step({hill:1})
  const copy=teamMatch(rt,rules('hill'),game.snapshot())
  assert.throws(()=>game.step({hill:8}))
  assert.throws(()=>game.step({hill:1},2))
  assert.deepEqual(game.snapshot(),copy.snapshot())
  assert.equal(game.step({hill:1}).outcome,'a')
  assert.deepEqual(copy.step({hill:1}),game.status())
  assert.throws(()=>game.step({}))
  const flag=teamMatch(rt,rules('flag'))
  assert.equal(flag.step({homeA:6}).flagA,2)
  assert.equal(flag.step({homeB:2}).b,1)
  const hide=teamMatch(rt,rules('hide'))
  hide.step({tagged:2})
  assert.equal(hide.step({tagged:4}).outcome,'a')
  const ball=teamMatch(rt,rules('ball'))
  ball.step({goal:1})
  assert.equal(ball.step({goal:1}).a,1)
  ball.step({})
  assert.equal(ball.step({goal:1}).outcome,'a')
  const coop=teamMatch(rt,rules('coop'))
  coop.step({interact:1})
  assert.equal(coop.step({interact:6}).a,1)
})
test('grip carries and throws a dynamic body and respects walls',()=>{
  for(const blocked of [true,false]){
    const raw=new rt.wasm.WasmEngine(30,60)
    try{
      raw.add_static_box(0,-.5,0,20,.5,20,0)
      if(blocked)raw.add_static_box(0,1,.7,.5,1,.1,0)
      const player=raw.spawn_character(0,0,0,0,[])
      const prop=raw.spawn(0,.5,1.4,1)
      assert.ok(raw.set_collider_sphere(prop,.25,0,false))
      assert.ok(raw.set_body(prop,0,1,.5,0,1,0))
      assert.ok(raw.configure_grip(player,new Uint32Array([prop])))
      raw.set_input(0,0,GRIP_ACTION.grab)
      for(let i=0;i<20;i++)raw.step()
      assert.equal(raw.carried(),blocked?0:prop)
      if(blocked)continue
      assert.ok(raw.entity_info(prop)[1]>.8)
      raw.set_input(0,0,GRIP_ACTION.throw)
      for(let i=0;i<10;i++)raw.step()
      assert.equal(raw.carried(),0)
      assert.ok(raw.entity_info(prop)[2]>2)
    }finally{raw.free()}
  }
})
test('repeating trigger and timer compose to a win',()=>{
  const d:GameDefinition={version:1,title:'Tor',objective:'Sammeln',world:'arena',seconds:10,resource:'Schalter',
    player:{controller:'character',camera:'third-person',health:100},
    experience:{movement:'agile',view:'side'},
    objects:[{id:'pad',kind:'switch',center:[0,1,0],half:[1,2,1],trigger:{on:'use',once:false}}],
    story:{slots:[{id:'hits',kind:'global',initial:0,max:4}],stages:[{title:'Start',profile:'normal',rules:[
      {id:'push',repeat:true,on:['pad'],actions:[{op:'add',slot:'hits',value:1}]},
      {id:'pulse',after:1,repeat:true,actions:[{op:'score',value:1}]},
      {id:'done',after:2,when:[{slot:'hits',min:2}],end:'win'}
    ]}]}}
  const g=gameplay(rt,KERN_VERSION,d)
  try{
    g.start()
    for(let i=0;i<120;i++)g.step({x:0,y:0,actions:i===0||i===3?USE:0})
    assert.equal(g.state().score,2)
    assert.equal(g.state().phase,'won')
  }finally{g.dispose()}
})
test('zone binding and camera orientation',()=>{
  const p={zones:[{object:'x',radius:2,echo:true}]}
  assert.throws(()=>checkExperience(p,['y']))
  const zone=bindZones(p,[{id:'x',center:[0,0,0]}])
  assert.equal(zone(0,1,0)?.echo,true)
  assert.equal(zone(0,3,0),undefined)
  assert.equal(fixedView('side').kind,'side')
})
test('prompt defaults complete compatible objectives and reject competing finales',()=>{
  const plan=blueprintFromPrompt('Sammle zwei Kisten, rette drei Personen und verteidige das Lager 15 Sekunden mit Musik und Minikarte')
  assert.deepEqual(plan.objectives,['collect','collect','rescue','rescue','rescue','return','defend'])
  assert.equal(plan.duration,15)
  assert.equal(plan.experience?.map,true)
  assert.throws(()=>blueprintFromPrompt('Verteidige und besiege zwei Gegner'))
})
test('two thrown bodies unlock a shared puzzle via host sensors at all supported rates',()=>{
  for(const hz of [30,60,120]){
    const raw=new rt.wasm.WasmEngine(30,hz)
    try{
      raw.add_static_box(0,-.5,0,20,.5,20,0)
      const player=raw.spawn_character(0,0,0,0,[])
      const props=[-.4,.4].map(x=>raw.spawn(x,.5,1.4,1))
      raw.enable_signals()
      props.forEach((id,i)=>{
        assert.ok(raw.set_collider_sphere(id,.2,0,false))
        assert.ok(raw.set_body(id,0,1,.5,0,1,0))
        assert.ok(raw.watch_zone(id,1<<i,new Float32Array([0,1,4,1,2,.25])))
      })
      assert.ok(raw.configure_grip(player,Uint32Array.from(props)))
      const match=teamMatch(rt,{mode:'coop',teamA:3,teamB:0,limit:hz*4,target:1})
      function advance(actions:number){
        raw.set_input(0,0,actions)
        raw.step()
        let interact=0
        const packet=raw.drain_signals()
        for(let i=0;i<packet.length;i+=4)if(packet[i+1]===1)interact|=packet[i+3]
        return match.step({interact})
      }
      for(let i=0;i<2;i++){
        advance(GRIP_ACTION.grab)
        assert.ok(raw.carried())
        for(let n=0;n<hz/3;n++)advance(0)
        advance(GRIP_ACTION.throw)
        for(let n=0;n<hz/2&&match.status().outcome==='running';n++)advance(0)
        assert.equal(match.status().outcome,i?'a':'running')
      }
    }finally{raw.free()}
  }
})
