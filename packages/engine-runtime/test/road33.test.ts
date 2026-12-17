import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {referenceRoadTick} from '../src/vehicle-reference.ts'

const {wasm}=await loadNodeRuntime()
function initial(){
    const a=new Float64Array(36)
    a[12]=1
    a.set([7.5,16,240/3.6,23,12,1,0,0,0,1,0,0,0,0,1,0,0,-10,10,1],16)
    return a
}
test('road integration matches the independent TS reference through braking and drift',()=>{
    const a=initial(), b=a.slice()
    for(let i=0;i<800;i++){
        for(const state of [a,b]) {
            state.set([i>=300&&i<340?1:i>=340&&i<375?-1:0,+(i<420),+(i>=420&&i<700||i>=750),
                +(i>=315&&i<328),i<280?0:0.002,0.01,0.98,0.12,0.01],24)
        }
        assert.ok(wasm.road_tick(a))
        referenceRoadTick(b)
        for(let j=0;j<16;j++)assert.ok(Math.abs(a[j]-b[j])<1e-7,'tick '+i+' field '+j)
        if(i===327)assert.ok(Math.abs(a[7])>0.3)
        if(i===699)assert.equal(a[2],0)
    }
    assert.equal(a[12],-1)
})
test('invalid road data cannot advance a vehicle',()=>{
    for(const [index,value] of [[0,NaN],[12,0],[24,Infinity],[33,11],[30,-1]]){
        const a=initial()
        a[index]=value
        const snapshot=a.slice()
        assert.equal(wasm.road_tick(a),false)
        assert.deepEqual(a,snapshot)
    }
    assert.equal(wasm.road_tick(new Float64Array(2)),false)
})
