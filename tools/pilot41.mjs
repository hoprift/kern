import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {loadNodeRuntime} from './node-runtime.ts'
import {instrumentDriving,instrumentAction} from '../examples/web-demo/shadow/overlay40.mjs'
import {createPilot} from '../examples/web-demo/shadow/pilot40.mjs'
import {referencePower} from '../packages/engine-runtime/src/vehicle-reference.ts'

const {wasm}=await loadNodeRuntime()
globalThis.kernRace={partyImpact:wasm.party_impact,raceMotion:wasm.race_motion,raceGrid:wasm.race_grid,raceContacts:wasm.race_contacts,raceItems:wasm.race_items}
for(const kind of [3,4])for(const brake of [0,1]){
    const p=new Float64Array([kind,0,0,25,0,1,0,0,0,0,1,brake])
    assert.ok(wasm.race_items(p))
    assert.equal(p[3],referencePower(25,kind===3,1,brake))
}
const hook=registerHooks({load(url,ctx,next){
    const result=next(url,ctx)
    const patch=url.endsWith('/racing/driving.js')?instrumentDriving:url.endsWith('/racing/action.js')?instrumentAction:null
    if(!patch)return result
    return {...result,source:patch(result.source.toString())}
}})
const driver=await import('../../racing/driving.js')
const {actionRace}=await import('../../racing/action.js')
const road=await import('../../racing/route.js')
const {models}=await import('../../racing/fleet.js')
hook.deregister()
const garage=Object.keys(models)
const dt=1/120
function race(course,type,count,laps,action,difficulty){
    driver.loadCourse(course)
    const car=driver.newDriver(type)
    const bots=Array.from({length:count},(_,i)=>({i,type:garage[i],difficulty,style:driver.styles[i],
        d:9+i*7,x:i%2?4.5:-4.5,speed:0,lift:0,finish:0,gear:1,shift:0,bodyRoll:0}))
    const items=action?actionRace(car,bots):null
    let t=0
    const start=performance.now()
    for(;t<30000*laps&&car.lapTimes.length<laps;t++){
        const {distance:d,x,v,lateral}=car
        const target=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
        const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-target)*2.7+lateral*.35
        const keys=new Set(v>driver.brakeSpeed(d+9,x)?'s':'w')
        if(Math.abs(error)>1)keys.add(error>0?'a':'d')
        if(t>=200&&t<280)keys.add('shift')
        driver.driveCar(car,keys,dt)
        driver.advanceBots(bots,car,car.time,dt,road.length*laps)
        items?.step(dt)
        items?.launch()
        assert.ok([car.distance,car.x,car.v,...bots.flatMap(b=>[b.d,b.x,b.speed])].every(Number.isFinite))
    }
    const result={track:course.id,type,count,action,difficulty,t,ms:performance.now()-start,laps:car.lapTimes}
    console.log(JSON.stringify(result))
    assert.equal(car.lapTimes.length,laps)
    assert.ok(car.lapTimes.every(time=>time>0))
    return car.lapTimes
}
const course=road.courses.find(c=>c.id==='alpine')
const quick=process.argv.includes('--quick')
for(const c of quick?[course]:road.courses)for(const type of quick?['coupe']:garage){
    race(c,type,0,1,false,'medium')
    race(c,type,5,1,false,'medium')
}
for(const level of ['easy','medium','hard']){
    const test=()=>race(course,'rally',5,level==='hard'?3:2,true,level)
    assert.deepEqual(test(),test())
}
const car=driver.newDriver()
car.v=30
driver.partyImpact(car,{dx:.25,dv:-3,back:.1,hard:true})
assert.deepEqual([car.x,car.v,car.distance,car.hit],[.25,27,-.1,.42])
const pilot=createPilot(()=>{})
pilot.reset(car,{})
globalThis.kernRace.raceMotion=()=>false
pilot.frame(car,dt,()=>driver.driveCar(car,new Set(),dt),()=>true)
assert.equal(pilot.status().authority,'stopped')
pilot.frame(car,dt,()=>assert.fail('advanced after stop'),()=>true)
assert.equal(pilot.status().ticks,0)
