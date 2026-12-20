import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {racePacket,collectRaceMoments,planRaceDuel,updateDriftTransfer,driftBonus} from '../src/race-events.ts'
import {createShooterPrediction,createShooterTools} from '../src/shooter-tools.ts'

test('race reorder preserves draft credit, overtake index and per-rival cooldown',()=>{
    const car:Parameters<typeof collectRaceMoments>[0]={
        distance:50,x:0,v:35,time:6,hit:0,scrape:0,lapTimes:[],draft:true,styleCue:'',styleAt:0
    }
    const bots=[{id:'a',x:0,d:62,speed:30},{id:'b',x:4,d:80,speed:25}]
    const first=racePacket(car,bots)
    first.p[22]=1
    first.p[40]=9
    collectRaceMoments(car,bots,first.p,first.keys)
    bots.reverse()
    const next=racePacket(car,bots)
    assert.equal(next.p[22],2)
    assert.equal(next.p[52],9)
    car.distance=65
    car.time++
    next.p[54]=1
    collectRaceMoments(car,bots,next.p,next.keys)
    assert.equal(car.moments?.[0].key,'slingshot')
    assert.equal(racePacket(car,bots),next)
})

test('drift transfer score is banked on release and wall bonus caps nitro',()=>{
    const car={driftPoints:40,switches:0,score:0,slideSide:-1,switchAt:0,
        air:false,slip:.5,v:32,styleCue:'',styleAt:0,time:3,nitro:98}
    updateDriftTransfer(car,0)
    driftBonus(car,'wall')
    assert.equal(car.nitro,100)
    car.driftPoints=0
    assert.equal(updateDriftTransfer(car,100),150)
    assert.equal(car.score,50)
    assert.equal(car.switches,0)
})

test('rival holds lane near a car and overtakes with clearance',()=>{
    const bot={d:200,speed:34,x:0}
    const row=new Float64Array(32)
    row.set([200,0,34,2,0,0,0,0,0,34,-8,8])
    row[28]=1
    const player={distance:202,x:0,v:30}
    planRaceDuel(row,bot,[bot],player,1000,2000)
    assert.equal(row[21],0)
    player.distance=220
    planRaceDuel(row,bot,[bot],player,1000,2000)
    assert.equal(row[21],1)
    assert.equal(row[22],2.9)
})

test('WASM weapon operations support custom catalog ordering and authoritative reloads',async()=>{
    const {wasm}=await loadNodeRuntime()
    const item={slot:1,max:4,draw:.25,reload:1,body:45,head:90,falloffStart:10,
        falloffEnd:30,minFactor:.5,kick:.05,hip:.04,focused:.005}
    const tools=createShooterTools(wasm.shooter_weapon,[item,{...item,slot:2},{...item,slot:3,melee:true}])
    const events:string[]=[]
    const kit=tools.createLoadout(name=>events.push(name))
    assert.equal(kit.index,0)
    assert.equal(kit.shoot(),true)
    assert.equal(kit.ammo,3)
    assert.equal(kit.refill(),true)
    assert.deepEqual(events,['shot','reload'])
    assert.equal(kit.syncStock({index:0,ammo:3,remaining:.4}),true)
    assert.equal(kit.reload,.5)
    assert.equal(kit.syncStock({index:0,ammo:3,remaining:1}),false)
    assert.equal(tools.damageAt(0,0,true),90)
})

test('shooter prediction replays pending movement once, without events',()=>{
    const queue=createShooterPrediction(2)
    const replay:boolean[]=[]
    const player={position:{x:0,y:0,z:0,toArray:()=>[0,0,0]},restore(){},
        update:()=>Array(9).fill(0),step(input:number[],event?:unknown,knife?:boolean){
            assert.equal(event,undefined)
            assert.equal(input.length,9)
            replay.push(!!knife)
        }}
    for(const index of [1,2]){
        queue.predict(player,.02,null,0,undefined,0)
        assert.ok(queue.send({index},()=>true))
    }
    const packet={seq:1,motion:Array(34).fill(0)}
    assert.ok(queue.reconcile(packet))
    assert.equal(queue.reconcile(packet),false)
    assert.deepEqual(replay,[true])
})
