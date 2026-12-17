import assert from 'node:assert/strict'
import * as road from '../../racing/route.js'
import * as surfaces from '../../racing/chassis.js'
import * as specials from '../../racing/specials.js'
import * as driver from '../../racing/driving.js'
import * as obstacles from '../../racing/obstacles.js'
import {padAt} from '../../racing/pads.js'
import {createPilot,tracks,garage} from '../examples/web-demo/shadow/pilot40.mjs'
import {loadNodeRuntime} from './node-runtime.ts'
const {wasm}=await loadNodeRuntime()
const queries={brakeSpeed:driver.brakeSpeed,padAt,get obstacles(){return obstacles.obstacles},laneAt:obstacles.laneAt,eruption:obstacles.eruption}
const dt=1/120
function race(track,type,count,difficulty='medium',fault=''){
    const course=road.courses.find(c=>c.id===track)
    assert.ok(course,track)
    driver.loadCourse(course)
    const car=driver.newDriver(type)
    const bots=Array.from({length:count},(_,i)=>({i,type:garage[i],difficulty,style:driver.styles[i],
        d:9+i*7,x:i%2?4.5:-4.5,speed:0,lift:0,finish:0,gear:1,shift:0,bodyRoll:0}))
    let calls=0
    const kern={roadTick:wasm.road_tick,roadEvents:wasm.road_events,traffic(p,rows,lap){
        const valid=wasm.traffic(p,rows,lap)
        if(++calls===350){
            if(fault==='throw')throw Error('test')
            if(fault==='drift')p[1]+=.01
            if(fault==='invalid')return false
        }
        return valid
    }}
    const pilot=createPilot({driver,road,surfaces,specials,queries,kern})
    pilot.reset(car,{online:false,action:false,bots:count,laps:1})
    let t=0
    for(;t<30000&&!car.lapTimes.length;t++){
        const {distance:d,x,v,lateral}=car
        const target=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
        const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-target)*2.7+lateral*.35
        const keys=new Set(v>driver.brakeSpeed(d+9,x)?'s':'w')
        if(Math.abs(error)>1)keys.add(error>0?'a':'d')
        if(t>=200&&t<280)keys.add('shift')
        if(fault==='original'){
            driver.driveCar(car,keys,dt)
            driver.advanceBots(bots,car,(t+1)*dt,dt,road.length)
        }else{
            if(fault==='switch'&&t===210)pilot.stop()
            if(fault==='switch'&&t===700)pilot.resume()
            pilot.tick(car,keys,dt)
            pilot.advanceBots(bots,car,(t+1)*dt,dt,road.length)
        }
    }
    const result={ticks:t,lap:car.lapTimes[0],distance:car.distance,x:car.x,v:car.v,bots:bots.map(b=>[b.d,b.x,b.speed,b.finish])}
    const status=pilot.status()
    if(fault==='original')return result
    if(fault&&fault!=='switch'){
        assert.equal(calls,350)
        assert.equal(status.authority,'racing')
        assert.equal(status.reason,{throw:'simulation',drift:'traffic',invalid:'invalid'}[fault])
        return result
    }
    console.log(JSON.stringify({...status,difficulty,lap:result.lap}))
    return status
}
let failed=0
const totals={runs:0,ticks:0,traffic:0,rear:0,side:0,draft:0,maxM:0}
for(const track of tracks)for(const type of garage)for(const count of [0,5]){
    const s=race(track,type,count)
    totals.runs++
    totals.ticks+=s.ticks
    totals.traffic+=s.trafficTicks
    for(const k of ['rear','side','draft'])totals[k]+=s[k]
    totals.maxM=Math.max(totals.maxM,s.maxM)
    if(!s.finish||s.authority!=='kern'||s.published!==s.ticks||count&&s.trafficTicks!==s.ticks)failed++
}
console.log(JSON.stringify(totals))
assert.ok(totals.rear&&totals.side&&totals.draft)
assert.equal(failed,0)
for(const level of ['easy','medium','hard']){
    const ref=race('alpine','rally',5,level,'original')
    for(const fault of ['throw','invalid','drift'])assert.deepEqual(race('alpine','rally',5,level,fault),ref)
    const s=race('alpine','rally',5,level,'switch')
    assert.ok(s.finish&&s.published===s.ticks-490)
}
