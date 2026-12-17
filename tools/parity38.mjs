import assert from 'node:assert/strict'
import {newDriver,partyImpact} from '../../racing/driving.js'
import {limits,length} from '../../racing/route.js'
import {createMovement} from '../../shooter/movement.js'
import {EngineBridge} from '../packages/engine-runtime/src/engine-bridge.ts'
import {characterArray} from '../packages/engine-runtime/src/character.ts'
import {arenaInput,directionalProfile} from '../packages/engine-runtime/src/integration.ts'
import {loadNodeRuntime} from './node-runtime.ts'
const runtime=await loadNodeRuntime()
let cases=0
for(const type of ['coupe','rally','muscle'])for(const gear of [-1,1])for(const fresh of [true,false]){
    const car=newDriver(type)
    Object.assign(car,{distance:3,gear,v:10,lateral:-7,slip:.2,lock:.3,steer:.1})
    const state=new Float64Array(80)
    state.set([3,0,10,-7,0,0,.1,.2,0,.3,0,0,gear])
    state[18]=car.spec.top
    state[37]=car.spec.nitroTop
    for(const [dx,dv,hard] of [[.5,2,false],[.4,1,true],[-20,-3,true],[0,2,true]]){
        const back=.15
        const packet=new Float64Array([dx,dv,back,+hard,+fresh,...limits(state[0]-gear*back,state[1]),length,0])
        assert.ok(runtime.wasm.party_impact(state,packet))
        partyImpact(car,{dx,dv,back,hard,fresh})
        for(const [i,key] of [[0,'distance'],[1,'x'],[2,'v'],[3,'lateral'],[5,'yawRate'],[7,'slip'],[9,'lock'],[51,'hit']])
            assert.ok(Math.abs(state[i]-car[key])<1e-8,JSON.stringify({type,gear,fresh,key,value:state[i],ref:car[key]}))
        const before=state.slice()
        packet[0]=NaN
        assert.equal(runtime.wasm.party_impact(state,packet),false)
        assert.deepEqual(state,before)
        cases++
    }
}
console.log(JSON.stringify({contacts:cases}))
assert.throws(()=>arenaInput({x:0,y:1,actions:4},0,NaN))
for(const yaw of [0,.45,-1.7]){
    const engine=new EngineBridge(runtime,0,120), w=engine.raw
    try{
        const actor=createMovement([])
        actor.position.set(0,0,0)
        w.add_static_box(0,-.5,0,30,.5,30,0)
        const id=w.spawn_character(0,0,0,0,characterArray({...directionalProfile,crouch_height:1.18}))
        let max=0
        for(let t=0;t<300;t++){
            const silent=t>=60&&t<180, sprint=t>=120&&t<240
            const aim=Math.min(1,t/45), x=+(t<180), y=+(t>=50)
            const keys=new Set()
            if(x)keys.add('KeyD')
            if(y)keys.add('KeyW')
            if(silent)keys.add('KeyG')
            if(sprint)keys.add('ShiftLeft')
            actor.update(1/120,keys,yaw,undefined,aim)
            const input=arenaInput({x,y,actions:sprint?4:0},yaw,aim,silent)
            w.set_input(input.x,input.y,input.actions)
            w.step()
            const p=w.entity_info(id)
            max=Math.max(max,Math.hypot(p[0]-actor.position.x,p[1]-actor.position.y,p[2]-actor.position.z))
        }
        console.log(JSON.stringify({yaw,max}))
        assert.ok(max<.001)
    }finally{engine.dispose()}
}
