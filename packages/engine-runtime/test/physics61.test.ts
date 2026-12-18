import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'

const {wasm}=await loadNodeRuntime()
test('the front bumper tests lateral overlap at crossing time, not the end of the tick',()=>{
    function cross(from:number,to:number){
        const packet=new Float64Array(8+64)
        packet.set([0,0,1,12.125,0,.5,0,0])
        const row=packet.subarray(8)
        row.set([10,10.5,to,60,1000,1])
        row[17]=21
        row[47]=from
        assert.ok(wasm.race_stage(1,packet))
        return [row[55],row[3]]
    }
    assert.deepEqual(cross(1.44,1.56),[1,60*.72])
    assert.deepEqual(cross(1.56,1.44),[0,60])
})

test('shooter steps ascend and descend at 30, 60 and 144 Hz without losing ground',()=>{
    const stairs=new Float64Array([ -2,0,1,2,.2,2, -2,0,0,2,.4,1, -2,0,-1,2,.2,0 ])
    for(const hz of [30,60,144]){
        const p=new Float64Array(64)
        p[2]=3;p[6]=1;p[34]=1/hz;p[38]=-1;p[43]=-21
        const seen=new Set<number>()
        for(let i=0;i<hz;i++){
            assert.ok(wasm.shooter_motion(p,stairs))
            assert.equal(p[6],1)
            seen.add(p[1])
        }
        assert.deepEqual([...seen],[0,.2,.4])
        assert.equal(p[1],0)
    }
})
