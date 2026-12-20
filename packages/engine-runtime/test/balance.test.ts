import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {createKern,generateGame,planGame} from '../src/sdk.ts'
import {evaluateBalance,tuneBalance} from '../src/balance.ts'

const runtime=await createKern((await loadNodeRuntime()).wasm)

test('paired seeded trials reproduce real inventory and spawn measurements',()=>{
    const d=generateGame(planGame('Sammle drei Kristalle'))
    const report=evaluateBalance(runtime,d,{seeds:[7,99]})
    assert.deepEqual(report,evaluateBalance(runtime,d,{seeds:[7,99]}))
    assert.equal(report.runs.length,6)
    assert.equal(report.meanResources,3)
    assert.equal(report.winRate,1)
    assert.ok(report.runs.every(r=>r.remaining===0))
    assert.ok(new Set(report.runs.map(r=>r.seconds)).size>1)
    const guard=generateGame(planGame('Besiege zwei Roboter'))
    assert.ok(evaluateBalance(runtime,guard,{seeds:[7]}).minSpawnClearance!>0)
})

test('deadline tuning checks unseen seeds and never edits the input',()=>{
    const d=generateGame(planGame('Autorennen mit fünf Checkpoints in 3 Sekunden'))
    const r=tuneBalance(runtime,d,1,{seeds:[1]})
    assert.equal(d.seconds,3)
    assert.equal(r.accepted,true)
    assert.ok(r.definition.seconds>3)
    assert.equal(r.baseline.winRate,0)
    assert.equal(r.verification.after.winRate,1)
    assert.ok(r.verification.after.runs.every(run=>run.seed!==1))
    assert.equal(tuneBalance(runtime,d,1,{maxSeconds:1,seeds:[1]}).accepted,false)
    assert.throws(()=>evaluateBalance(runtime,d,{seeds:[]}))
})
