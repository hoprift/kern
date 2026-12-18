import {test} from 'node:test'
import assert from 'node:assert/strict'
import {graphicsProfile,detailCount,presentationClock,framePacer,detailScale} from '../src/graphics.ts'

test('quality budgets keep low inexpensive and unknown profiles safe',()=>{
    const levels=['low','medium','high','ultra'].map(graphicsProfile)
    assert.deepEqual(levels.map(p=>p.shadow),[0,1024,2048,4096])
    assert.equal(graphicsProfile('constructor'),levels[1])
    assert.equal(levels[0].bloom+levels[0].flash+levels[0].reflection,0)
    assert.ok(levels.every((p,i)=>!i||p.detail>levels[i-1]!.detail))
})
test('only scenery detail is reduced and the far plane wins',()=>{
    const count=(d:number,q:number)=>detailCount(d,440,q,9,5,2)
    assert.deepEqual([0,165,166,291,440].map(d=>count(d,1)),[9,9,5,2,0])
    assert.equal(count(180,.55),2)
    assert.equal(count(180,1.3),9)
})

import {frameBudget,shadowClock} from '../src/graphics.ts'

test('budget handles slow devices, target changes, pauses and sustained recovery',()=>{
    const b=frameBudget()
    for(let i=0;i<60;i++)b.sample(i*400,60)
    assert.equal(b.sample(25000,60),.6)
    b.reset()
    assert.equal(b.sample(90000,60),.6)
    for(let i=1;i<=360;i++)b.sample(90000+i*16,60)
    assert.ok(b.sample(96000,60)>.6)
    assert.equal(b.sample(97000,120),1)
    assert.equal(b.sample(98000,0),1)
})
test('shadow refresh is bounded and camera cuts invalidate the cache',()=>{
    const tick=shadowClock()
    assert.ok(tick(0,false))
    assert.ok(!tick(.2,false))
    assert.ok(tick(0,false,true))
    assert.equal(Array.from({length:240},()=>tick(1/240,true)).filter(Boolean).length,60)
})

test('presentation clock preserves cadence across refresh rates and drops stalls',()=>{
    for(const hz of [60,144,240,600]){
        const due=presentationClock()
        assert.ok(due(0,30))
        assert.equal(Array.from({length:hz},()=>due(1/hz,30)).filter(Boolean).length,30)
        assert.ok(due(2,30))
        assert.ok(!due(1/600,30))
        assert.ok(due(0,30,true))
        assert.ok(!due(NaN,30))
    }
})

test('frame deadlines tolerate jitter, skip missed frames and recover after cuts',()=>{
    for(const hz of [60,120,144]){
        const due=framePacer()
        let count=0
        for(let i=0;i<1440;i++)if(due(i*1000/144+(i%2)*.12,hz))count++
        assert.equal(count,hz*10)
        assert.ok(due(30000,hz))
        assert.ok(!due(30001,hz))
        assert.ok(due(30002,hz,true))
        assert.ok(due(0,hz))
        assert.ok(due(1,0))
        assert.ok(!due(NaN,hz))
    }
    assert.deepEqual([.2,.6,.8,1,2,NaN].map(detailScale),[.8,.8,.9,1,1,1])
})
