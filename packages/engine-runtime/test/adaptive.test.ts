import test from 'node:test'
import assert from 'node:assert/strict'
import {adaptiveAnimation, adaptiveBufferScale, adaptiveGeometry, adaptiveResolutionState,
    createAdaptiveScheduler, createQuickPeek, sceneryTiers} from '../src/adaptive.ts'

test('presentation pressure never changes decision ticks, hit geometry or the resting policy',()=>{
    const schedule=createAdaptiveScheduler({shadows:2})
    const actors=[{id:'a',distance:30},{id:'b',distance:10},{id:'c',distance:20,critical:true},
        {id:'d',distance:200,restingTicks:121},{id:'e',distance:75,cosmetic:true,restingTicks:120}]
    const full=schedule.plan(8,actors), low=schedule.plan(8,actors,.5)
    assert.deepEqual(full.map(a=>a.think),low.map(a=>a.think))
    assert.deepEqual(full.map(a=>a.sleep),[false,false,false,false,true])
    assert.deepEqual(full.filter(a=>a.shadow).map(a=>a.id),['b','c'])
    assert.deepEqual(low.filter(a=>a.shadow).map(a=>a.id),['c'])
    assert.deepEqual(schedule.plan(8,[...actors].reverse()).reverse(),full)
    assert.throws(()=>schedule.plan(1,[actors[0],actors[0]]))
    assert.equal(Array.from({length:60},(_,i)=>adaptiveAnimation(i,'a',80)).filter(Boolean).length,15)
    assert.deepEqual(adaptiveGeometry(100,.5,2,1,2),{geometry:1,renderNear:false})
    assert.deepEqual(adaptiveGeometry(169,1,1,1,2),{geometry:1,renderNear:true})
})

test('scenery batching preserves order and resolution can fall independently of effects',()=>{
    assert.deepEqual(sceneryTiers([1,4,2,3],v=>v),[[4,3],[2],[1]])
    const scale=adaptiveResolutionState()
    assert.equal(scale.update(.9,1),true)
    assert.equal(scale.update(.7,1),false)
    assert.equal(scale.scale,.7)
    assert.equal(adaptiveBufferScale(.7,1),.9)
    assert.equal(scale.update(.5,.8),true)
    assert.equal(adaptiveBufferScale(.5,.8),.4)
})

test('quick peek strafes and returns through normal inputs',()=>{
    const p={grounded:true,position:{x:0,z:0},velocity:{x:0,z:0}}
    const peek=createQuickPeek()
    const keys=new Set(['KeyE'])
    assert.ok(peek.update(.01,keys,p,0).has('KeyD'))
    assert.equal(keys.size,1)
    p.position.x=.5
    assert.ok(peek.update(.01,new Set(),p,0).has('KeyA'))
    assert.equal(peek.update(.01,new Set(),p,0,false).size,0)
})
