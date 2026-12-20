import test from 'node:test'
import assert from 'node:assert/strict'
import {runtimeLoader,gameLoop,graphicsController,compositePass,snapshotWindow,acknowledgedInputs,predictionWindow,audioMixer,graphicsContext} from '../src/client.ts'

test('loader shares concurrent work, retries failure and rejects incompatible ABI',async()=>{
    let calls=0
    const load=runtimeLoader('1',1,async()=>{if(!calls++)throw Error('offline');return 5},'1')
    const first=load()
    assert.equal(first,load())
    await assert.rejects(first)
    assert.equal(await load(),5)
    assert.equal(calls,2)
    await assert.rejects(runtimeLoader('1',2,async()=>5,'1')())
})
test('external draw clock clamps stalls and keeps independent fixed ticks',()=>{
    let steps=0
    const frames:number[]=[]
    const loop=gameLoop((_,dt)=>frames.push(dt),{hz:20,fixedUpdate:()=>steps++})
    for(const now of [1,26,51,5051])loop.tick(now)
    assert.deepEqual(frames,[0,.025,.025,.1])
    assert.equal(steps,3)
    const graphics=graphicsController(1.6)
    assert.equal(graphics.ratio(.5,2),.8)
    assert.equal(graphics.sample(1,0),1)
})
test('resolve failure restores the previous render target and counter policy',()=>{
    let target='original'
    const renderer={info:{autoReset:true},getRenderTarget:()=>target,setRenderTarget:(t:string|null)=>{target=t??''}}
    assert.throws(()=>compositePass(renderer,'offscreen',()=>assert.equal(target,'offscreen'),()=>{
        assert.equal(renderer.info.autoReset,false)
        throw Error('resolve')
    }))
    assert.equal(target,'original')
    assert.equal(renderer.info.autoReset,true)
})
test('snapshot selection and acknowledgement preserve only unconfirmed inputs',()=>{
    const samples=[{stamp:0},{stamp:20},{stamp:40}]
    assert.equal(snapshotWindow(samples,25).fraction,.25)
    assert.equal(snapshotWindow(samples,70).age,.03)
    const history=acknowledgedInputs(2)
    history.push({seq:1})
    history.push({seq:2})
    assert.equal(history.full,true)
    assert.equal(history.acknowledge(3,2),false)
    assert.ok(history.acknowledge(1,2))
    assert.equal(history.acknowledge(1,2),false)
    history.replay(entry=>assert.equal(entry.seq,2))
    const predicted=predictionWindow<number>()
    for(const n of [1,2,3])predicted.advance(n)
    const replay:number[]=[]
    predicted.reconcile(1,value=>replay.push(value))
    assert.deepEqual(replay,[2,3])
})
test('context hooks detach and mixer routes nested channels',()=>{
    const canvas=new EventTarget() as HTMLCanvasElement
    let restored=0
    const context=graphicsContext(canvas,()=>{},()=>restored++)
    canvas.dispatchEvent(new Event('webglcontextlost'))
    assert.equal(context.available,false)
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    context.dispose()
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    assert.equal(restored,1)
    const routes=new Map()
    const ctx={createGain:()=>({connect(to:unknown){routes.set(this,to)},disconnect(){routes.delete(this)}})} as unknown as AudioContext
    const mix=audioMixer(ctx,{} as AudioNode,['road','motor'],{motor:'road'})
    assert.equal(routes.get(mix.buses.motor),mix.buses.road)
    mix.dispose()
    assert.equal(routes.size,0)
})
