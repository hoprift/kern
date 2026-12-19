import {test} from 'node:test'
import assert from 'node:assert/strict'
import {report} from '../../../tools/release-report.ts'

function fixture() {
    const codes:Record<string,number>=Object.fromEntries(
        'format clippy wasmClippy build tests version validation dependencies quality sdk frames memory stress interactions sprint course'.split(' ').map(k=>[k,0]))
    const runs=['moving','contacts'].flatMap(mode=>Array.from({length:3},()=>({
        mode,hz:60,firstTickMs:4,frameMs:{p95:16.7},frames:720,begin:20,end:200,
    })))
    const samples=['switch','reset'].flatMap(kind=>Array.from({length:51},(_,i)=>({
        kind,i,wasm:1,heap:1,geometries:1,textures:1,programs:1,materials:1,nodes:1,listeners:1,
    })))
    const longRuns=['racing','forma-large','physics-pit-100','characters-10','directional-10'].map(scene=>({
        scene,ticks:100000,finite:true,deterministic:true,wasmGrowthBytes:0,
    }))
    const data:Record<string,unknown>={
        validation:{ok:true,summary:{checks:1,passed:1,failed:0}},dependencies:{ok:true,cycles:[]},
        sdk:{ok:true,version:'test',abi:1,node:{},web:{}},
        quality:{ok:true,quick:false,longRuns,viewsAfterGrowth:{freshViewValid:true,oldViewDetached:true},
            sceneSwitches:{cycles:200,wasmGrowthBytes:0,gcAvailable:true},
            stability:Object.fromEntries(['resting','pileup','pit-1000'].map(name=>[name,{finite:true,ticks:20000}]))},
        frames:{runs,gpu:'test',browser:'test'},memory:{cycles:50,samples},
    }
    return {runs,codes,samples,longRuns,data,evaluate:()=>report(codes,id=>data[id])}
}

test('passing local checks cannot certify untested targets or real networks',()=>{
    const r=fixture().evaluate()
    assert.equal(r.local,'green')
    assert.equal(r.status,'yellow')
})
test('missing evidence, failed commands and nondeterminism block release independently',()=>{
    const f=fixture()
    delete f.data.sdk
    delete f.codes.course
    f.codes.tests=1
    f.longRuns[1].deterministic=false
    const r=f.evaluate()
    assert.equal(r.status,'red')
    assert.equal(r.rows.filter(row=>row.status==='red').length,4)
})
test('frame and first tick budgets use independent medians, invalid or partial samples fail',()=>{
    const f=fixture()
    f.runs[0].frameMs.p95=25
    assert.equal(f.evaluate().local,'green')
    f.runs[1].frameMs.p95=20
    f.runs[3].firstTickMs=f.runs[5].firstTickMs=22
    assert.equal(f.evaluate().rows.filter(r=>r.status==='red').length,2)
    f.runs[0].frameMs.p95=NaN
    f.runs.pop()
    assert.equal(f.evaluate().rows.filter(r=>r.status==='red').length,2)
})
test('memory gate recomputes trends from samples',()=>{
    const f=fixture()
    for(const s of f.samples.slice(-3)) s.geometries++
    assert.equal(f.evaluate().local,'red')
})
