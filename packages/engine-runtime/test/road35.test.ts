import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {referenceRoadTick} from '../src/vehicle-reference.ts'

const {wasm}=await loadNodeRuntime()
test('brake profile, ice, cornering, drift, wall and ramp match the independent oracle',()=>{
    const a=new Float64Array(80)
    a[2]=40;a[12]=3
    a.set([7.5,16,65,23,12,1,0,0,0,1,0,0,0,0,1,0,0,-10,10,1,35,74,0,0,0,0,500,21],16)
    const b=a.slice()
    let assist=0,slip=0,air=0
    for(let i=0;i<1300;i++){
        for(const row of [a,b]){
            row[24]=i<20?0:i<110?1:i<175?-1:0
            row[27]=+(i>=40&&i<80)
            row[28]=i<220?-.009:0
            row[48]=i<50?34:68
            row[50]=+(i>=90&&i<140)
            row[42]=i===400?0:500
        }
        assert.ok(wasm.road_tick(a))
        referenceRoadTick(b)
        for(let j=0;j<a.length;j++)assert.ok(Math.abs(a[j]-b[j])<1e-6,'tick '+i+' field '+j+' '+a[j]+' vs '+b[j])
        assist=Math.max(assist,a[49]);slip=Math.max(slip,Math.abs(a[7]));air+=a[41]
    }
    assert.ok(assist>.5&&slip>.3&&air>10)
})
test('track events are consumed once and cannot overwrite a rejected state',()=>{
    const row=new Float64Array(80)
    row[2]=40;row[18]=65;row[64]=-1;row[69]=1
    assert.ok(wasm.road_events(row))
    assert.ok(wasm.road_events(row))
    assert.equal(row[2],40*.71)
    row[65]=1;row[48]=NaN
    const saved=row.slice()
    assert.equal(wasm.road_events(row),false)
    assert.deepEqual(row,saved)
})
