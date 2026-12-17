import assert from 'node:assert/strict'
import * as road from '../../racing/route.js'
import * as surfaces from '../../racing/chassis.js'
import * as specials from '../../racing/specials.js'
import * as driver from '../../racing/driving.js'
import * as obstacles from '../../racing/obstacles.js'
import {padAt} from '../../racing/pads.js'
import {createPilot} from '../examples/web-demo/shadow/pilot40.mjs'
import {loadNodeRuntime} from './node-runtime.ts'
const {wasm}=await loadNodeRuntime()
const queries={brakeSpeed:driver.brakeSpeed,padAt,get obstacles(){return obstacles.obstacles},laneAt:obstacles.laneAt,eruption:obstacles.eruption}
const scenario={online:false,action:false,bots:0,laps:1}
function run(fps,fault='none',overrides={}){
    driver.loadCourse(road.courses.find(c=>c.id==='alpine'))
    const car=driver.newDriver('coupe')
    let calls=0,ticks=0,frames=0
    const kern={roadEvents:wasm.road_events,roadTick(packet){
        calls++
        if(calls===211&&fault==='throw')throw Error('test')
        const valid=wasm.road_tick(packet)
        if(calls===211){
            if(fault==='nan')packet[1]=NaN
            if(fault==='drift')packet[0]+=.01
            if(fault==='lap')packet[0]=road.length
        }
        return valid
    }}
    const pilot=createPilot({driver,road,surfaces,specials,queries,kern})
    pilot.reset(car,{...scenario,...overrides})
    if(Object.keys(overrides).length){
        assert.equal(pilot.status().reason,'excluded')
        return
    }
    const start=performance.now()
    const active=()=>car.lapTimes.length===0
    function step(dt){
        assert.equal(dt,1/120)
        const {distance:d,x,v,lateral}=car
        const target=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
        const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-target)*2.7+lateral*.35
        const keys=new Set(v>driver.brakeSpeed(d+9,x)?'s':'w')
        if(Math.abs(error)>1)keys.add(error>0?'a':'d')
        if(ticks>=200&&ticks<280)keys.add('shift')
        if(fault==='original')driver.driveCar(car,keys,dt)
        else pilot.tick(car,keys,dt)
        if(ticks===210&&fault!=='none'&&fault!=='original'){
            pilot.resume()
            assert.equal(pilot.status().authority,'racing')
        }
        ticks++
        assert.ok(Math.abs(car.time-ticks/120)<1e-8)
    }
    while(active()&&frames++<20000){
        pilot.frame(car,1/fps,step,active)
        const distance=car.distance
        pilot.render(car,()=>assert.ok(Number.isFinite(car.distance)))
        assert.equal(car.distance,distance)
    }
    const ms=performance.now()-start
    const status=pilot.status()
    console.log(JSON.stringify({fps,fault,ms,...(fault==='original'?{authority:'racing'}:status),ticks,lap:car.lapTimes[0]}))
    assert.equal(car.lapTimes.length,1)
    if(fault==='none'){
        assert.equal(status.authority,'kern')
        assert.equal(status.published,ticks)
        assert.ok(status.finish)
    }else if(fault!=='original'){
        assert.equal(status.reason,({throw:'simulation',nan:'invalid',drift:'drift',lap:'lap'})[fault])
        assert.equal(calls,211)
        assert.equal(status.published,210)
    }
    return {ticks,lap:car.lapTimes[0],distance:car.distance,x:car.x,v:car.v}
}
for(const option of [{online:true},{action:true},{bots:1},{laps:2}])run(60,'none',option)
for(const variant of ['car','track','tuning','state']){
    const car=driver.newDriver(variant==='car'?'unknown':'coupe')
    if(variant==='track')driver.loadCourse(road.courses.find(c=>c.id==='dubai'))
    if(variant==='tuning')car.spec={...car.spec,top:1}
    if(variant==='state')car.v=1
    const pilot=createPilot({driver,road,kern:{}})
    pilot.reset(car,scenario)
    assert.equal(pilot.status().authority,'racing')
    assert.equal(pilot.status().reason,['car','track'].includes(variant)?'excluded':'initial')
    driver.loadCourse(road.courses.find(c=>c.id==='alpine'))
}
const original=run(60,'original')
for(const fps of [30,60,120,144]){
    const result=run(fps)
    assert.equal(result.ticks,original.ticks)
    for(const key of Object.keys(result))assert.ok(Math.abs(result[key]-original[key])<1e-6)
}
for(const fault of ['throw','nan','drift','lap'])assert.deepEqual(run(60,fault),original)

// Unlike the clean lap, these inputs intentionally hit guardrails or hold
// the handbrake. Compare every tick against the unmodified game.
const paths=['w','left','right','slalom','hand','nitro','reverse','launch','brake','taps','burn','mix','steer']
for(const mode of paths){
    driver.loadCourse(road.courses.find(c=>c.id==='alpine'))
    const car=driver.newDriver('coupe')
    const kern={roadEvents:wasm.road_events,roadTick:wasm.road_tick}
    const pilot=createPilot({driver,road,surfaces,specials,queries,kern})
    pilot.reset(car,scenario)
    if(mode==='launch')driver.launch(car,.1)
    let contacts=0
    for(let t=0;t<5000;t++){
        const keys=new Set(mode==='reverse'||mode==='brake'&&t%500>=300?'s':'w')
        if(mode==='left')keys.add('a')
        if(mode==='right')keys.add('d')
        if(mode==='slalom')keys.add(t%160<80?'a':'d')
        if(mode==='hand'&&t>300){keys.add(' ');keys.add('a')}
        if(mode==='nitro')keys.add('shift')
        if(mode==='taps'&&t%91<20)keys.add(t%182<91?'a':'d')
        if(mode==='burn')keys.add(' ')
        if(mode==='mix'&&t%308>140){keys.add(t%616>308?'a':'d');if(t%308>230)keys.add(' ')}
        if(mode==='steer'&&t%250>100)keys.add('a')
        pilot.tick(car,keys,1/120)
        if(car.contact)contacts++
    }
    const status=pilot.status()
    assert.equal(status.published,5000,JSON.stringify({mode,status}))
    if(mode==='burn')assert.equal(car.distance,0)
    if(['hand','slalom','mix'].includes(mode))assert.ok(contacts>0)
    console.log(JSON.stringify({mode,contacts,maxM:status.maxM}))
}
