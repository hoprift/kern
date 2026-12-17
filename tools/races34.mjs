import assert from 'node:assert/strict'
import * as road from '../../racing/route.js'
import * as surfaces from '../../racing/chassis.js'
import * as specials from '../../racing/specials.js'
import {advanceBots,loadCourse,newDriver,driveCar,brakeSpeed,partyImpact} from '../../racing/driving.js'
import * as obstacles from '../../racing/obstacles.js'
import {padAt} from '../../racing/pads.js'
import {drive} from '../examples/web-demo/shadow/road.mjs'
import {loadNodeRuntime} from './node-runtime.ts'

const {wasm,memory}=await loadNodeRuntime()
const queries={brakeSpeed,padAt,get obstacles(){return obstacles.obstacles},laneAt:obstacles.laneAt,eruption:obstacles.eruption}
const kern={roadTick:wasm.road_tick,roadEvents:wasm.road_events}
const dt=1/120
function packet(c){
    const s=c.spec, a=new Float64Array(80)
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
    return drive(road,surfaces,specials,queries,kern,a,{x:+keys.has('d')-keys.has('a'),
        gas:+keys.has('w'),brake:+keys.has('s'),nitro:keys.has('shift')},0,t)
}
function race(id,observe,type=null,opponents=false){
    loadCourse(road.courses.find(c=>c.id===id))
    const c=newDriver(type??'coupe',!type), a=packet(c), laps=[], path=[]
    const rows=new Float64Array(5*16)
    const bots=opponents?Array.from({length:5},(_,i)=>({i,d:8+i*9,x:i===0?0:i%2?3:-3,speed:0,lift:0})):[]
    // Snapshot the AI at its pre-contact boundary, without changing its decisions.
    if(observe)for(const b of bots){
        let last
        const row=rows.subarray(16*b.i,16*b.i+16)
        Object.defineProperty(b,'previousGap',{get(){return last},set(value){
            last=value
            row.set([b.d,b.x,b.speed,b.lift,row[4],...road.limits(b.d,b.x),+!!b.air,1])
        }})
    }
    let rear=0,side=0,draft=0
    let seen=false,bytes=0,divergence=null
    let ticks=0,max=0,sum=0,air=0,first=null,ms=0,originalMs=0
    for(;ticks<120000 && c.lapTimes.length<3;ticks++){
        if(ticks===1200)bytes=memory.buffer.byteLength
        const keys=controls(c)
        if(ticks>=200 && ticks<280)keys.add('shift')
        const previous=c.distance
        const before=performance.now()
        driveCar(c,keys,dt)
        if(opponents){
            for(const b of bots){
                rows[16*b.i+4]=b.x
                rows[16*b.i+9]=b.d
                rows[16*b.i+8]=0
            }
            advanceBots(bots,c,(ticks+1)*dt,dt,3*road.length)
        }
        originalMs+=performance.now()-before
        path.push(c.distance,c.x,c.v,c.lift)
        if(opponents)for(const b of bots)path.push(b.d,b.x,b.speed)
        if(!observe)continue
        const begin=performance.now()
        let p=predict(a,keys,ticks)
        if(opponents){
            a.set(road.limits(a[0],a[1]),33)
            assert.ok(wasm.traffic(a,rows,road.length))
            for(let j=13;j<rows.length;j+=16){
                if(rows[j]===1)rear++
                if(rows[j]===2)side++
            }
            if(a[79]>.04)draft++
            p=road.roadPoint(a[0],a[1]).p
        }
        ms+=performance.now()-begin
        const q=road.roadPoint(c.distance,c.x).p
        const delta=Math.hypot(p.x-q.x,p.z-q.z)
        assert.ok(Number.isFinite(delta))

        if(process.env.TRACE && ticks>=Number(process.env.TRACE)){
            const diffs=[c.distance,c.x,c.v,c.lateral,c.yaw,c.yawRate,c.steer,c.slip,c.transfer,c.lock||0,c.kick,c.driftDir,c.gear,c.shift,+c.brakeHeld,c.turbo].map((v,i)=>Math.abs(a[i]-v)>1e-8?i+':'+(a[i]-v).toPrecision(3):'').filter(Boolean)
            if(diffs.length && !seen){seen=true;console.log(id,ticks+1,diffs.join(','),c.distance,c.x,c.air,c.unsettled,c.hit,c.turbo,c.limiter,c.recovery)}
        }
        if(!divergence && (delta>1e-4 || Math.abs(c.v-a[2])>1e-4))divergence={
            tick:ticks+1,d:previous,delta,dv:a[2]-c.v,dx:a[1]-c.x,air:c.air,
            pad:c.padTime,hit:c.hit,turbo:c.turbo,limiter:c.limiter,advice:brakeSpeed(previous+c.v*.3,c.x)}
        if(delta>.1)first??=ticks+1
        sum+=delta**2
        max=Math.max(max,delta)
        if(c.air)air++
        if(c.lapTimes.length>laps.length)laps.push(a[0]-c.distance)
    }
    assert.equal(c.lapTimes.length,3)
    assert.equal(memory.buffer.byteLength,bytes)
    if(observe){
        if(opponents)assert.ok(rear>0 && side>0 && draft>0)
        assert.ok(max<.001,id+' position error '+max)
        assert.ok(laps.length===3 && laps.every(gap=>Math.abs(gap)<.001))
    }
    return {path,stats:{id,type,opponents,rear,side,draft,divergence,bytes,ticks,max,rms:Math.sqrt(sum/ticks),first,laps,air,ms,originalMs}}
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
            assert.ok(a.slice(44,48).every(v=>v===0))
        }
    }
    console.log(JSON.stringify({event,flight,peak,liftError,fuel:a[36]}))
    if(event==='jump')assert.ok(flight>0 && peak>1.6 && !a[41] && liftError<.01)
    if(event==='nitro')assert.equal(a[36],0)
}
if(process.argv.includes('--traffic')){
    for(const id of ['coast2','alpine','mesa']){
        const baseline=race(id,false,null,true), observed=race(id,true,null,true)
        assert.deepEqual(observed.path,baseline.path)
        console.log(JSON.stringify(observed.stats))
    }
}else if(process.argv.includes('--garage')){
    const garage=['coupe','muscle','rally','roadster','pickup','hyper','safari','surf']
    const tracks=['port','sakura','lava','hawaii','savanna','moon','vegas','rio']
    for(const [i,type] of garage.entries()){
        const id=tracks[i]

        const baseline=race(id,false,type), observed=race(id,true,type)
        assert.deepEqual(observed.path,baseline.path)
        console.log(JSON.stringify(observed.stats))
    }
}else for(const id of ['coast2','alpine','mesa']){
    const baseline=race(id,false), observed=race(id,true)
    assert.deepEqual(observed.path,baseline.path)
    console.log(JSON.stringify(observed.stats))
}
