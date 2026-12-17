import test from 'node:test'
import assert from 'node:assert/strict'
import { fixedInput } from '../src/fixed-input.ts'
import { bindSimulation, directionalInput, directionalProfile, createKern } from '../src/sdk.ts'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'

const zero = { x: 0, y: 0, actions: 0 }
test('parallel sessions survive irregular frames, replay and run the original callback once per tick', async () => {
    const sdk = await createKern((await loadNodeRuntime()).wasm)
    for (const scene of ['character','racing'] as const) for (const hz of [60,120]) {
        const hashes = new Set<string>()
        for (const fps of [30,60,144]) {
            const game = sdk.open({ scene, tickRate:hz, character:scene==='character'?directionalProfile:undefined })
            try {
                game.record()
                game.start()
                let calls=0
                const clock=bindSimulation({game,hz,budget:8,legacy(v,t){
                    assert.equal(t,calls++)
                    assert.equal(v.actions,0)
                },mapInput:scene==='character'?v=>directionalInput(v):undefined})
                clock.enqueue(0,{...zero,y:1})
                clock.sample(500000,{...zero,x:1})
                for(let f=1;f<=fps*2;f++) if(f<fps/2||f>fps) clock.advance(Math.round(f*1e6/fps))
                while(clock.advance(2e6).backlog) { /* drain deferred ticks */ }
                assert.equal(calls,hz*2)
                assert.equal(sdk.verify(game.save()).hash,game.hash)
                hashes.add(game.hash)
            } finally { game.dispose() }
        }
        assert.equal(hashes.size,1)
    }
})
test('legacy only, failed callbacks and yaw',()=>{
    assert.throws(()=>bindSimulation({hz:60}))
    const clock=bindSimulation({hz:120,legacy(){throw Error('abort')}})
    assert.throws(()=>clock.advance(10000),/abort/)
    assert.throws(()=>clock.advance(10000),/out of sync/)
    assert.equal(directionalInput({...zero,y:1},Math.PI/2).x,-1)
    assert.equal(directionalInput({...zero,x:1}).x,.85)
    assert.throws(()=>directionalInput(zero,NaN))
})
test('fixed input maps absolute time to tick starts and preserves taps', () => {
    for (const hz of [60,120]) for (const fps of [30,60,144]) {
        const seen: number[] = []
        const clock = fixedInput(hz, (v, t, dt) => {
            assert.equal(t, seen.length)
            assert.equal(dt, 1/hz)
            seen.push(v.actions)
        })
        clock.sample(500000, {...zero, actions:2})
        clock.sample(500000, zero)
        for(let i=1;i<=fps;i++) clock.advance(Math.round(i*1e6/fps))
        assert.equal(seen.length,hz)
        assert.deepEqual(seen.filter(Boolean),[2])
        assert.equal(seen[hz/2],2)
    }
})
test('budget retains backlog, reset clears held and queued input, invalid samples fail', () => {
    const seen: number[] = []
    const clock = fixedInput(60, v => seen.push(v.x), 2)
    const input = {...zero,x:1}
    clock.enqueue(0,input)
    input.x=0
    assert.equal(clock.advance(100000).backlog,4)
    assert.equal(clock.advance(100000).backlog,2)
    assert.throws(()=>clock.advance(99999))
    assert.throws(()=>clock.enqueue(0,zero))
    assert.throws(()=>clock.sample(100000,{...zero,x:NaN}))
    clock.enqueue(4,{...zero,x:-1})
    clock.reset()
    clock.advance(20000)
    assert.deepEqual(seen,[1,1,1,1,0])
})
