import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {referenceRoadTick} from '../src/vehicle-reference.ts'

const {wasm}=await loadNodeRuntime()
function road(){
    const a=new Float64Array(48)
    a[2]=30
    a[12]=2
    a.set([7.5,16,65,23,12,1,0,0,0,1,0,0,0,0,1,0,0,-10,10,1,35,74,1,0,0,0,6,21],16)
    return a
}
test('road extension follows independent nitro, flight and contact reference',()=>{
    const a=road(),b=a.slice()
    let air=0
    for(let i=0;i<600;i++){
        for(const row of [a,b]){
            row[42]=row[0]<=6?6-row[0]:500
            if(i===200)row.set([.5,2,.1,1],44)
            if(i===300)row.set([-.4,-3,.2,0],44)
        }
        assert.ok(wasm.road_tick(a))
        referenceRoadTick(b)
        for(let j=0;j<a.length;j++)assert.ok(Math.abs(a[j]-b[j])<1e-7,'tick '+i+' field '+j)
        air+=a[41]
        assert.ok(a.slice(44).every(v=>v===0))
    }
    assert.ok(air>30&&a[41]===0&&a[36]===0)
})
test('invalid event fields leave the entire packet unchanged',()=>{
    for(const [index,value] of [[36,-1],[37,0],[38,2],[39,-1],[40,Infinity],[41,-1],[43,0],[44,NaN],[46,-1],[47,2]]){
        const a=road()
        a[index]=value
        const original=a.slice()
        assert.equal(wasm.road_tick(a),false)
        assert.deepEqual(a,original)
    }
})
