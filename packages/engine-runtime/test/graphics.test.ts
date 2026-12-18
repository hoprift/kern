import {test} from 'node:test'
import assert from 'node:assert/strict'
import {graphicsProfile,detailCount} from '../src/graphics.ts'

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
