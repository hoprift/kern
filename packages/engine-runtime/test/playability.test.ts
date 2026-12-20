import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {createKern,generateGame,planGame,type MarkerGame,type WorldSource} from '../src/sdk.ts'
import {checkPlayability} from '../src/playability.ts'

const kern=await createKern((await loadNodeRuntime()).wasm)
for(const [idea,tickRate] of [['Sammle drei Kristalle',30],['Autorennen mit fünf Checkpoints',60],['Besiege zwei Roboter',120]] as const)
    test('Verified arena gameplay '+idea,()=>{
        const d=generateGame(planGame(idea))
        const report=checkPlayability(kern,d,{tickRate})
        assert.equal(report.ok,true,report.issue?.detail)
        assert.deepEqual(report.checks,['definition','pause','transforms','motion','restore','restart','determinism','objectives','replay'])
        assert.equal(report.bot?.outcome,'won')
        assert.equal(report.bot?.replay,true)
        assert.equal(report.bot?.hz,tickRate)
    })

test('Structured deadline failure identifies the target',()=>{
    const game=generateGame(planGame('Autorennen mit fünf Checkpoints in 3 Sekunden'))
    const report=checkPlayability(kern,game)
    assert.equal(report.ok,false)
    assert.equal(report.issue?.code,'timeout')
    assert.match(report.issue!.target!,/^gate-/)
    assert.equal(report.issue?.tick,180)
})

const pin={world:{id:'trial',revision:4},manifestHash:'a'.repeat(64)}
const round:MarkerGame={schema:1,game:'markerRound',kern:'0.21.0',pin,spawn:'start',goals:['first','second'],seconds:60}
const world:WorldSource={revision:'trial@4#'+pin.manifestHash,layout:{
    halfExtent:30,centerLine:[],obstacles:[],spawn:{x:0,y:0,z:0,yaw:0},
    markers:[
        {id:'start',kind:'spawn',position:[0,0,0]},
        {id:'first',kind:'goal',position:[0,0,5]},
        {id:'second',kind:'goal',position:[3,0,14]},
    ],
}}
test('Pinned marker route can win and restore, wrong pins fail closed',()=>{
    const report=checkPlayability(kern,round,{world})
    assert.equal(report.ok,true,JSON.stringify(report))
    assert.ok(report.checks.includes('replay'))
    assert.equal(checkPlayability(kern,round,{world:{...world,revision:'other'}}).issue?.code,'definition')
})
test('Missing inputs in a scripted route never count as a victory',()=>{
    const report=checkPlayability(kern,round,{world,solution:[{x:0,y:0,actions:0}]})
    assert.equal(report.issue?.code,'stuck')
    assert.equal(report.issue?.tick,1)
    assert.equal(report.issue?.target,'first')
})
