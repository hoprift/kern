import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {loadNodeRuntime} from './node-runtime.ts'
import {instrumentDriving,instrumentAction} from '../examples/web-demo/shadow/overlay40.mjs'
import {offlineModule} from '../examples/web-demo/shadow/offline43.mjs'
import {createPilot} from '../examples/web-demo/shadow/pilot40.mjs'
import {referencePower} from '../packages/engine-runtime/src/vehicle-reference.ts'

const {wasm}=await loadNodeRuntime()
globalThis.kernRace={raceStage:wasm.race_stage,partyImpact:wasm.party_impact,raceMotion:wasm.race_motion,raceGrid:wasm.race_grid,raceContacts:wasm.race_contacts,raceItems:wasm.race_items}
for(const kind of [3,4])for(const brake of [0,1]){
    const p=new Float64Array([kind,0,0,25,0,1,0,0,0,0,1,brake])
    assert.ok(wasm.race_items(p))
    assert.equal(p[3],referencePower(25,kind===3,1,brake))
}
const hook=registerHooks({load(url,ctx,next){
    const result=next(url,ctx)
    const patch=url.endsWith('/racing/driving.js')?instrumentDriving:url.endsWith('/racing/action.js')?instrumentAction:null
    if(!patch){
        if(!url.includes('/racing/')||!url.endsWith('.js'))return result
        const src=offlineModule(url.split('/').pop(),result.source.toString())
        return src?{...result,source:src}:result
    }
    return {...result,source:patch(result.source.toString())}
}})
const driver=await import('../../racing/driving.js')
const {actionRace}=await import('../../racing/action.js')
const road=await import('../../racing/route.js')
const {models}=await import('../../racing/fleet.js')
const {offlineField}=await import('../../racing/stunts.js')
const {finishField}=await import('../../racing/finish-order.js')
const {lapRecorder,ghostPose,betterLap}=await import('../../racing/ghost.js')
hook.deregister()
const garage=Object.keys(models)
const dt=1/120
function race(course,type,count,laps,action,difficulty){
    driver.loadCourse(course)
    const car=driver.newDriver(type)
    const bots=Array.from({length:count},(_,i)=>({i,type:garage[i],difficulty,style:driver.styles[i],
        d:9+i*7,x:i%2?4.5:-4.5,speed:0,lift:0,finish:0,gear:1,shift:0,bodyRoll:0}))
    const items=action?actionRace(car,bots):null
    let t=0,rank=0
    const recorder=lapRecorder(car,road.length)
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
        rank=offlineField(car,bots,road.length*laps)
        if(!car.lapTimes.length)recorder.update()
        items?.step(dt)
        items?.launch()
        assert.ok([car.distance,car.x,car.v,...bots.flatMap(b=>[b.d,b.x,b.speed])].every(Number.isFinite))
    }
    const ms=performance.now()-start
    assert.ok(rank>=1&&rank<=count+1)
    if(laps===1){
        const ghost=recorder.finish(car.lapTimes[0])
        assert.ok(ghost&&ghost.frames.length>10)
        assert.ok(Math.abs(ghostPose(ghost,ghost.time).distance-road.length)<.2)
        assert.ok(betterLap(ghost.time,ghost.time+1))
    }
    const finish=finishField(bots,car.time,road.length*laps)
    const field=finish()
    assert.ok(field.every(b=>b.finish>0),course.id+' missing AI finish')
    const result={rank,score:car.score,track:course.id,type,count,action,difficulty,t,ms,laps:car.lapTimes}
    console.log(JSON.stringify(result))
    assert.equal(car.lapTimes.length,laps)
    assert.ok(car.lapTimes.every(time=>time>0))
    return [car.lapTimes,car.score,rank,field.map(b=>b.finish)]
}
const course=road.courses.find(c=>c.id==='alpine')
const quick=process.argv.includes('--quick')
const part=Number(process.env.KERN_RACE_PART??0)
const parts=Number(process.env.KERN_RACE_PARTS??1)
assert.ok(Number.isInteger(parts)&&Number.isInteger(part)&&part>=0&&parts<=road.courses.length&&part<parts)
for(const c of quick?[course]:road.courses.filter((_,i)=>i%parts===part))for(const type of quick?['coupe']:garage){
    race(c,type,0,1,false,'medium')
    race(c,type,5,1,false,'medium')
}
if(part===0)for(const level of ['easy','medium','hard']){
    const test=()=>race(course,'rally',5,level==='hard'?3:2,true,level)
    assert.deepEqual(test(),test())
}
if(part===0){
    driver.loadCourse(course)
    const rival={i:0,d:road.length-100,x:0,speed:30,lift:0,power:{kind:3,left:.05}}
    const settled=finishField([rival],100,road.length)()[0]
    assert.ok(settled.finish>101&&settled.finish<110)
    assert.equal(settled.power,null)
    assert.equal(rival.power.left,.05)
    for(const kind of [0,1,2,3,4]){
        const player=driver.newDriver(),bot={d:0,x:0,speed:0,lift:0}
        const items=actionRace(player,[bot])
        player.distance=kind===1?19:16.32;player.x=kind===1?3:0;player.v=50
        if(kind<3){
            items.cars[1].kind=kind
            items.launch(items.cars[1])
            for(let i=0;i<610;i++)items.step(dt)
            assert.equal(items.shots.length,0)
            if(kind===0)assert.ok(player.slip&&player.v===37)
            if(kind===1)assert.ok(player.lateral&&player.v===42)
            if(kind===2)assert.ok(player.v<25)
            items.cars[0].kind=kind
            items.launch(undefined,true);items.step(dt)
            assert.ok(items.shots[0].d<player.distance)
        }else{
            player.distance=road.length-100
            items.cars[0].kind=kind;items.launch()
            const ticks=kind===3?288:600,keys=new Set('w')
            for(let i=0;i<ticks;i++){driver.driveCar(player,keys,dt);items.step(dt)}
            assert.equal(player.power,null)
            assert.equal(player.lapTimes.length,1)
            if(kind===3)assert.ok(Math.abs(player.distance-road.length-140)<1e-6)
            else assert.ok(player.distance>road.length+250)
        }
    }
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
