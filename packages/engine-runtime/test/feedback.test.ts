import {test} from 'node:test'
import assert from 'node:assert/strict'
import {effectPool,roomResponse,soundPath,surfaceEffect} from '../src/feedback.ts'

test('audio attenuation, stereo, occlusion, tunnel and approach',()=>{
    const clear=soundPath(10,-5,20,45)
    const covered=soundPath(10,-5,20,45,true)
    assert.ok(covered.gain<clear.gain&&covered.cutoff<clear.cutoff)
    assert.ok(clear.pan<0&&clear.pitch>1)
    assert.ok(soundPath(10,5,-20,45).pitch<1)
    assert.equal(soundPath(45,0,0,45).gain,0)
    assert.equal(roomResponse(false),0)
    assert.ok(roomResponse(true,80)>roomResponse(true,0))
})

test('fixed effect capacity, reduced resolution, range limit and reset',()=>{
    const p=effectPool(64,48)
    const first=p.take(1,0)
    for(let i=1;i<64;i++)p.take(1,0)
    assert.equal(p.take(1,4),first)
    assert.equal(p.count(10,48),0)
    assert.equal(p.count(10,36),5)
    p.quality(.84)
    assert.equal(p.limit,44)
    p.quality(.6)
    assert.equal(p.limit,25)
    assert.equal(p.slots.filter(s=>s.life>0).length,25)
    p.quality(1)
    assert.equal(p.slots.filter(s=>s.life>0).length,25)
    p.reset()
    assert.ok(p.slots.every(s=>!s.life))
    assert.throws(()=>effectPool(5000,10))
})

test('effect integration at different frame rates and safe material fallback',()=>{
    const run=(fps:number)=>{
        const pool=effectPool(1,10)
        const p=pool.take(2,10)
        p.vy=2
        for(let i=0;i<fps;i++)pool.advance(1/fps)
        return p.y
    }
    assert.ok(Math.abs(run(30)-run(144))<1e-10)
    assert.equal(surfaceEffect('constructor'),surfaceEffect('concrete'))
    assert.equal(new Set(['metal','wood','concrete','snow'].map(k=>surfaceEffect(k).pitch)).size,4)
})
