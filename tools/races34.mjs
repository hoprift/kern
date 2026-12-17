import assert from 'node:assert/strict'
import * as road from '../../racing/route.js'
import * as surfaces from '../../racing/chassis.js'
import * as specials from '../../racing/specials.js'
import {loadCourse,newDriver,driveCar,brakeSpeed,partyImpact} from '../../racing/driving.js'
import {drive} from '../examples/web-demo/shadow/road.mjs'
import {loadNodeRuntime} from './node-runtime.ts'

const {wasm,memory}=await loadNodeRuntime()
const kern={roadTick:wasm.road_tick}
const dt=1/120
function packet(c){
    const s=c.spec, a=new Float64Array(48)
    a.set([c.distance,c.x,c.v,0,0,0,0,0,0,0,0,0,1,0,0,0,
        s.accel,s.brake,s.top,s.grip,s.response,s.drift,s.rough,s.aero])
    a.set([c.nitro,s.nitroTop],36)
    return a
}
// Input generator follows Racing's simulate.js. Only the original chooses controls.
function controls(c){
    const {distance:d,x,v,lateral}=c
    const target=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
    const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-target)*2.7+lateral*.35
    const keys=new Set(v>brakeSpeed(d+9,x)?'s':'w')
    if(Math.abs(error)>1)keys.add(error>0?'a':'d')
    return keys
}
function predict(a,keys,t){
    return drive(road,surfaces,specials,kern,a,{x:+keys.has('d')-keys.has('a'),
        gas:+keys.has('w'),brake:+keys.has('s'),nitro:keys.has('shift')},0,t)
}
function race(id,observe){
    loadCourse(road.courses.find(c=>c.id===id))
    const c=newDriver('coupe',true), a=packet(c), laps=[], path=[]
    let bytes=0
    let ticks=0,max=0,sum=0,air=0,first=null,ms=0,originalMs=0
    for(;ticks<120000 && c.lapTimes.length<3;ticks++){
        if(ticks===1200)bytes=memory.buffer.byteLength
        const keys=controls(c)
        if(ticks>=200 && ticks<280)keys.add('shift')
        const before=performance.now()
        driveCar(c,keys,dt)
        originalMs+=performance.now()-before
        path.push(c.distance,c.x,c.v,c.lift)
        if(!observe)continue
        const begin=performance.now()
        const p=predict(a,keys,ticks)
        ms+=performance.now()-begin
        const q=road.roadPoint(c.distance,c.x).p
        const delta=Math.hypot(p.x-q.x,p.z-q.z)
        assert.ok(Number.isFinite(delta))
        if(delta>.1)first??=ticks+1
        sum+=delta**2
        max=Math.max(max,delta)
        if(c.air)air++
        if(c.lapTimes.length>laps.length)laps.push(Math.round(a[0]-c.distance))
    }
    assert.equal(c.lapTimes.length,3)
    assert.equal(memory.buffer.byteLength,bytes)
    if(observe)assert.ok(first===null||first>480)
    return {path,stats:{id,bytes,ticks,max,rms:Math.sqrt(sum/ticks),first,laps,air,ms,originalMs}}
}
loadCourse(road.courses[0])
for(const event of ['nitro','jump','side','rear']){
    const c=newDriver('coupe',true)
    c.v=event==='jump'?35:12
    if(event==='jump')c.distance=c.furthest=road.jumps[0]-1
    const a=packet(c),keys=new Set(['w'])
    if(event==='nitro')keys.add('shift')
    let peak=0,liftError=0,flight=0
    for(let i=0;i<(event==='jump'?160:event==='nitro'?150:1);i++){
        driveCar(c,keys,dt)
        if(event==='side'||event==='rear'){
            const dx=event==='side'?0.45:0,dv=dx?2:-4,back=dx?0:0.06
            partyImpact(c,{dx,dv,back,hard:true})
            a.set([dx,dv,back,1],44)
        }
        predict(a,keys,i)
        if(c.air)flight++
        peak=Math.max(peak,a[39])
        liftError=Math.max(liftError,Math.abs(a[39]-c.lift))
        if(event!=='jump'){
            for(const [j,value] of [[0,c.distance],[1,c.x],[2,c.v],[3,c.lateral],[5,c.yawRate],[36,c.nitro]])
                assert.ok(Math.abs(a[j]-value)<.001,event+' '+i+' '+j+' '+a[j]+' vs '+value)
            assert.ok(a.slice(44).every(v=>v===0))
        }
    }
    console.log(JSON.stringify({event,flight,peak,liftError,fuel:a[36]}))
    if(event==='jump')assert.ok(flight>0 && peak>1.6 && !a[41] && liftError<.01)
    if(event==='nitro')assert.equal(a[36],0)
}
for(const id of ['coast2','alpine','mesa']){
    const baseline=race(id,false), observed=race(id,true)
    assert.deepEqual(observed.path,baseline.path)
    console.log(JSON.stringify(observed.stats))
}
