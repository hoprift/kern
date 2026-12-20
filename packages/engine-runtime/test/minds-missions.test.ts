import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {createKern} from '../src/sdk.ts'
import {createNavigation} from '../src/navigation.ts'
import {decideNpc,scanNpcTargets,wildlifeStep,localDetour,type NpcProfile} from '../src/npc-mind.ts'
import {advanceMilestones,createMissions,type MissionChain} from '../src/missions.ts'
import {createRaceAction} from '../src/race-action.ts'
import {createTraversal} from '../src/shooter-traversal.ts'

const nav=createNavigation({format:'forma.nav.cells.1',cell:1,centers:[[0,0,0],[1,0,0],[2,0,0]],neighbors:[[1],[0,2],[1]]})
const profile:NpcProfile={home:0,faction:'guard',hostile:['bandit'],range:1,cycle:100,memoryTicks:10,
    schedule:[{from:0,task:'patrol',cells:[0,1]},{from:40,task:'trade',cells:[2]}],
    needs:[{name:'water',interval:80,cell:1}]}

test('Faction filters, shared warning, cover, expiring memory and needs',()=>{
    const seen=[{cell:0,faction:'guard'},{cell:2,faction:'bandit'}]
    const chase=decideNpc(nav,profile,{tick:0,at:0,seen})
    assert.equal(chase.task,'chase')
    assert.equal(chase.warning,2)
    assert.equal(decideNpc(nav,profile,{tick:1,at:1,seen}).task,'attack')
    assert.equal(decideNpc(nav,profile,{tick:2,at:1,allyWarning:2}).task,'investigate')
    assert.equal(decideNpc(nav,profile,{tick:3,at:0},chase.state).goal,2)
    assert.equal(decideNpc(nav,profile,{tick:10,at:0},chase.state).task,'patrol')
    assert.equal(decideNpc(nav,profile,{tick:30,at:1,threatened:true,cover:[0],seen}).activity,'cover')
    assert.equal(decideNpc(nav,profile,{tick:40,at:0}).activity,'trade')
    const water=decideNpc(nav,profile,{tick:80,at:1})
    assert.equal(water.activity,'water')
    assert.equal(decideNpc(nav,profile,{tick:81,at:1},water.state).activity,'trade')
    assert.throws(()=>decideNpc(nav,profile,{tick:79,at:1},water.state))
})

test('Vertical separation, distant respawns and local detours',()=>{
    const a={x:1,y:0,z:0,yaw:0}
    const players=[{player:{x:1,y:8,z:0,health:1}},{player:{x:3,y:0,z:0,health:1}}]
    assert.deepEqual(scanNpcTargets(a,players,2),{d2:0,targetDistance:4,p:players[1].player})
    assert.equal(wildlifeStep(10,11000,1,.01,1),null)
    assert.equal(wildlifeStep(0,11000,1,.01,1),.125)
    const raw={ground_path(data:Float32Array){assert.equal(data[0],-2);return Float32Array.of(1,0,0)}}
    assert.equal(localDetour(raw,a,x=>x),-Math.PI/2)
})

const plan:MissionChain={revision:'v1',party:['a','b'],start:'camp',steps:[
    {id:'camp',objectives:[{event:'wood',count:2},{event:'join',count:1,each:true}],rewards:{coin:2},next:'market'},
    {id:'market',dialogue:{speaker:'Alice',text:'Ferry?'},choices:[{id:'buy',label:'Yes',next:'port',cost:{coin:2}},{id:'decline',label:'No',next:'road'}]},
    {id:'road',objectives:[{event:'walk',count:1}],ending:'home'},
    {id:'port',objectives:[{event:'sail',count:1}],ending:'away',rewards:{pass:1}},
]}
test('Party contributions, dialogue, trade, branch rewards and validated replay',()=>{
    const game=createMissions(plan)
    const event={type:'event',actor:'a',id:'wood',sequence:1} as const
    game.dispatch(event)
    assert.throws(()=>game.dispatch(event))
    game.dispatch({...event,sequence:2,actor:'b'})
    game.dispatch({...event,sequence:3,id:'join'})
    assert.equal(game.read().step,'camp')
    assert.throws(()=>game.dispatch({...event,sequence:4,id:'join'}))
    game.dispatch({...event,sequence:4,id:'join',actor:'b'})
    assert.equal(game.read().dialogue?.speaker,'Alice')
    const fork=game.save()
    game.dispatch({...event,sequence:5,type:'choice',id:'buy'})
    game.dispatch({...event,sequence:6,id:'sail'})
    assert.equal(game.read().ending,'away')
    assert.deepEqual(game.read().balances,{a:{coin:0,pass:1},b:{coin:2,pass:1}})
    assert.deepEqual(createMissions(plan,game.save()).read(),game.read())
    assert.throws(()=>game.dispatch({...event,sequence:7,id:'sail'}))
    const other=createMissions(plan,fork)
    other.dispatch({...event,sequence:5,type:'choice',id:'decline'})
    other.dispatch({...event,sequence:6,id:'walk'})
    assert.equal(other.read().ending,'home')
    assert.throws(()=>createMissions(plan,{...fork,revision:'v0'}))
    assert.throws(()=>createMissions({...plan,steps:[{...plan.steps[0],next:'camp'}]}))
})

const kern=await createKern((await loadNodeRuntime()).wasm)
test('Race action invokes native item simulation and preserves car identity',()=>{
    const car={v:2,d:0,x:0}
    const game=createRaceAction({kern,length:1000,limits:()=>[-10,10],citySplit:()=>false,forked:()=>false,
        rows:[50],chances:[30,30,30,5,5],names:['a','b','c','d','e']},car,[])
    game.step(1/120)
    assert.equal(game.cars[0].car,car)
    assert.equal(game.boxes.length,3)
    assert.throws(()=>game.step(1/30))
})
test('Traversal keeps client snapshots compatible with the native movement packet',()=>{
    class Vector{
        data=[0,0,0]
        toArray(target:Float64Array,offset=0){target.set(this.data,offset)}
        fromArray(source:Float64Array,offset=0){this.data=Array.from(source.subarray(offset,offset+3))}
    }
    const p=createTraversal({position:new Vector(),velocity:new Vector(),shooter_motion:kern.shooter_motion,bounds:()=>()=>new Float64Array()})
    const before=p.snapshot()
    assert.equal(before.length,34)
    p.update(.01,new Set(['KeyW']),0)
    assert.notDeepEqual(p.snapshot(),before)
    assert.equal(p.restore([NaN]),false)
    assert.equal(p.restore(before),true)
    assert.deepEqual(p.snapshot(),before)
})

test('Independent milestones persist, imply prerequisites and skip completed checks',()=>{
    const m=[false,false,false]
    assert.equal(advanceMilestones(m,{1:()=>true},{1:[0]}),2)
    assert.equal(advanceMilestones(m,{1:()=>assert.fail(),2:()=>true}),-1)
    assert.deepEqual(m,[true,true,true])
})
