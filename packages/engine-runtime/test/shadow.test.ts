import test from 'node:test'
import assert from 'node:assert/strict'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'
import { createKern } from '../src/sdk.ts'
import { observeSimulation } from '../src/shadow.ts'

const rt = await loadNodeRuntime()
const kern = await createKern(rt.wasm)
const move = Object.freeze({ x:0, y:1, actions:0 })
for (const scene of ['character','racing'] as const) for (const tickRate of [60,120]) {
    test(`isolated observer ${scene} at ${tickRate} Hz stops on divergence`,()=>{
        const settings = {scene,tickRate}
        const game = kern.open(settings)
        const observer = kern.shadow({scene:settings,toleranceM:0.01})
        try {
            game.start()
            for(let t=1;t<=tickRate;t++){
                game.frame(1/tickRate,move)
                const hash=game.hash
                assert.ok(observer.observe(t,move,game.actorPosition()))
                assert.equal(game.hash,hash)
            }
            game.frame(1/tickRate,move)
            const p=game.actorPosition()
            p[0]+=0.5
            assert.equal(observer.observe(tickRate+1,move,p),false)
            assert.equal(observer.report().reason,'distance')
            assert.equal(observer.report().checked,tickRate+1)
            assert.ok(Math.abs(observer.report().maxDeltaM-0.5)<1e-5)
            game.frame(1/tickRate,move)
            assert.equal(game.tick,tickRate+2)
            assert.equal(observer.observe(game.tick,move,game.actorPosition()),false)
        } finally {observer.stop();game.dispose()}
    })
}

test('disabled observer never opens a session and setup failure is isolated',()=>{
    let opens=0
    const fail=()=>{opens++;throw Error('offline')}
    assert.equal(observeSimulation(fail,false).report().reason,'disabled')
    assert.equal(opens,0)
    assert.equal(observeSimulation(fail,{scene:{scene:'racing'},toleranceM:1}).report().reason,'setup')
    assert.equal(opens,1)
})

test('observer stops on bad samples, gaps, manual shutdown or a failed mapper',()=>{
    const options = {scene:{scene:'character' as const},toleranceM:1}
    const gap=kern.shadow(options)
    assert.equal(gap.observe(2,move,[0,0,0]),false)
    assert.equal(gap.report().reason,'sequence')
    const invalid=kern.shadow(options)
    assert.equal(invalid.observe(1,move,[NaN,0,0]),false)
    assert.equal(invalid.report().reason,'sample')
    const mapper=kern.shadow({...options,mapInput(){throw Error('bad mapping')}})
    assert.equal(mapper.observe(1,move,[0,0,0]),false)
    assert.equal(mapper.report().reason,'simulation')
    const manual=kern.shadow(options)
    manual.stop()
    manual.stop()
    assert.equal(manual.report().reason,'stopped')
    assert.equal(kern.shadow({...options,toleranceM:NaN}).active,false)
})
