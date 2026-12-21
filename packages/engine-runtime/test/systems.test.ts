import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {createKern,createRegion,createRegionStore,bindWorldObjects,regionFields,createReplicaClient,
    createSociety,climateAt,newLife,stepLife,resolveLoads,vehicleImpact,hullForces,plantFoot,matchMotion,
    transitionRagdoll,strideTargets,generateScenario,ruleGraph,compileRules,optimizeScenario,type RegionSave,type RegionPlan,
    type MotionFrame} from '../src/sdk.ts'

const climate={seed:3,dayTicks:3600,seasonDays:3}
const plan:RegionPlan={id:'island',revision:4,hz:60,climate,objects:bindWorldObjects([
    {id:'gate',position:[0,0,0]},{id:'player',position:[2,0,0]},{id:'field',position:[80,0,20]}
],{
    gate:{health:{max:10},door:{locked:true,key:'gold'},interaction:{range:2},material:{type:'wood'},
        flammable:{ignitionTemperature:280,damagePerSecond:60},network:{replicated:true}},
    player:{life:{}},field:{habitat:{water:50,plants:40,grazers:15,predators:2}}
})}
test('locked and burning door shares collision, events, save and filtered replica',()=>{
    const r=createRegion(plan),host=r.createPublisher('world'),client=createReplicaClient('world',{attributes:regionFields})
    client.receive(host.publish(0,r.replicas()))
    assert.equal(r.use('gate',[3,0,0],['gold']),false)
    assert.equal(r.use('gate',[1,0,0],[]),false)
    assert.equal(r.blocks('gate'),true)
    assert.ok(r.use('gate',[1,0,0],['gold']))
    assert.ok(!r.blocks('gate'))
    assert.ok(r.use('gate',[0,0,0],[]))
    assert.ok(!r.heat('gate',279))
    assert.ok(r.heat('gate',280))
    r.advance(10)
    assert.deepEqual(r.drain().map(e=>e.type),['opened','closed','ignited','destroyed'])
    assert.ok(!r.blocks('gate'))
    client.receive(host.publish(10,r.replicas()))
    assert.deepEqual(client.sample(),r.replicas())
    assert.deepEqual(Object.keys(client.sample()),['gate'])
    assert.throws(()=>createRegion({...plan,revision:5},r.snapshot()))
    assert.throws(()=>createRegion({...plan,objects:[...plan.objects,plan.objects[0]]}))
})
test('sleep and restore match continuous climate, habitat, wounds and events',()=>{
    let stored:RegionSave|undefined
    const store=createRegionStore(()=>stored,s=>{stored=structuredClone(s)})
    const direct=createRegion(plan),paused=store.load(plan,0)
    for(const r of [direct,paused]){
        r.damage('player',10)
        r.treat('player','wound',5)
        r.advance(3)
        r.heat('gate',300)
        r.drain()
    }
    store.unload('island')
    assert.deepEqual(store.loaded(),[])
    direct.advance(11200)
    const restored=store.load(plan,11200)
    assert.deepEqual(restored.snapshot(),direct.snapshot())
    assert.deepEqual(restored.drain(),direct.drain())
    assert.notEqual(restored.snapshot().objects.field.habitat?.plants,40)
    assert.equal(restored.climateAtObject('field').season,'summer')
    assert.throws(()=>restored.advance(30))
})
test('front moves east, rain extinguishes and exposure changes illness',()=>{
    assert.deepEqual(climateAt(climate,0).rain,climateAt(climate,1200,200).rain)
    const wet=createRegion({...plan,climate:{...climate,seed:1}})
    wet.heat('gate',300)
    wet.advance(2)
    assert.equal(wet.snapshot().objects.gate.burning,false)
    const s=stepLife({...newLife(),bodyTemperature:32,hunger:0,thirst:0},1,-10,1,true)
    assert.ok(s.illness>0&&s.health<99&&s.energy<100)
    assert.equal(stepLife({...newLife(),health:50},1).health,50.45)
    assert.equal(stepLife({...newLife(),health:50,hunger:0,thirst:0},1).health,48.6)
})
test('faction and personal memory determine squad assignments across restore',()=>{
    const roster={a:'camp',b:'camp',c:'camp',d:'port'}
    const society=createSociety(roster)
    society.remember({actor:'d',target:'a',value:-80,tick:2})
    const restored=createSociety(roster,society.save())
    assert.deepEqual(restored.squad('a','d',['c','b']).map(m=>m.role),['suppress','flank-left','flank-right'])
    restored.remember({actor:'d',target:'a',value:100,tick:3})
    assert.equal(restored.attitude('a','d'),'ally')
    assert.equal(restored.attitude('b','d'),'neutral')
    assert.throws(()=>restored.remember({actor:'a',target:'b',value:1,tick:2}))
})
test('support failure redistributes load and cascades, rejects cycles',()=>{
    const a={id:'a',mass:1,area:1,strength:10,supports:[]}
    const b={...a,id:'b',strength:80}
    const roof={...a,id:'roof',mass:10,strength:200,supports:['a','b']}
    assert.deepEqual(resolveLoads([roof,a,b]).failed,['a','b','roof'])
    const region=createRegion({...plan,objects:[{...a,strength:500}, {...roof,supports:['a']}].map(p=>({
        id:p.id,position:[0,0,0],components:{health:{max:10},structure:p}
    }))})
    assert.ok(region.blocks('roof'))
    region.damage('a',9)
    assert.ok(!region.blocks('roof'))
    assert.deepEqual(region.drain().map(e=>e.id),['a','a','roof'])
    assert.throws(()=>resolveLoads([roof,{...a,supports:['roof']},b]))
    assert.ok(Math.abs(hullForces(500,1,1,.5,0).acceleration)<1e-9)
    assert.ok(hullForces(500,1,1,.5,1).acceleration<0)
    const car=vehicleImpact({engine:1,steering:1,chassis:1},1000,12,'front')
    assert.ok(car.engine<car.steering&&car.chassis<1)
})
test('motion features, foot plane and reversible physics blend',()=>{
    assert.ok(strideTargets(.25,2,1)[1][1]>0)
    assert.deepEqual(strideTargets(.25,2,1),strideTargets(1.25,2,1))
    const f:MotionFrame={clip:'walk',frame:1,velocity:[1,0,0],future:[1,0,0],feet:[[0,0,0],[1,0,0]],
        pose:{hip:{position:[0,1,0],rotation:[0,0,0,1]}}}
    assert.equal(matchMotion([{...f,clip:'jump',velocity:[1,4,0]},f],f).frame.clip,'walk')
    const leg=plantFoot([0,1,0],[0,.5,.2],[0,0,0],[0,.5,1],0,.15,[0,1,0])
    assert.ok(Math.abs(leg.end[1]-.22)<1e-6)
    const down=structuredClone(f.pose)
    down.hip.position[1]=0
    const half=transitionRagdoll(f.pose,down,0,true,.15)
    assert.equal(half.pose.hip.position[1],.5)
    assert.deepEqual(transitionRagdoll(f.pose,down,half.weight,false,.15).pose,f.pose)
})
test('editable rules compile to actual bot games with independent verification',async()=>{
    const runtime=await createKern((await loadNodeRuntime()).wasm)
    const d=generateScenario('Sammle drei Kristalle',true)
    const nodes=ruleGraph(d)
    assert.deepEqual(nodes[1].rule.requires,[nodes[0].id])
    nodes[0].rule.requires=[nodes[1].id]
    assert.throws(()=>compileRules(d,nodes))
    const race=generateScenario('Autorennen mit fünf Checkpoints in 3 Sekunden')
    const r=optimizeScenario(runtime,race,1,{seeds:[1]})
    assert.ok(r.accepted&&r.after.winRate>r.before.winRate)
    assert.equal(race.seconds,3)
})
