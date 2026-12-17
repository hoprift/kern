import assert from 'node:assert/strict'
import {newDriver,partyImpact} from '../../racing/driving.js'
import {length} from '../../racing/route.js'
import {loadNodeRuntime} from './node-runtime.ts'
const {wasm}=await loadNodeRuntime()
const pairs=new Float64Array(19*3)
const cars=[newDriver(),newDriver(),newDriver()]
const seats=[[0,1],[0,2],[1,2]]
const read=i=>pairs.subarray(i*19,i*19+19)
function frame(dt,apply=false){
    for(const [k,[i,j]] of seats.entries()){
        const state=c=>[c.distance,c.x,c.v,c.lift]
        read(k).set([...state(cars[i]),...state(cars[j]),0,0])
    }
    assert.ok(wasm.road_pairs(pairs,length,dt))
    if(apply)for(const [k,[i,j]] of seats.entries()){
        const p=read(k)
        if(!p[17])continue
        for(const [seat,sign] of [[i,1],[j,-1]]){
            partyImpact(cars[seat],{dx:p[11]*sign,dv:p[12]*sign,back:p[sign===1?13:14],hard:!!p[15],fresh:!!p[16]})
        }
    }
}
for(let i=0;i<3;i++)Object.assign(cars[i],{v:40-i*10,distance:100+i*3.9})
frame(.05,true)
assert.deepEqual(seats.map((_,k)=>read(k)[17]),[1,0,1])
assert.ok(Math.abs(cars[0].v-34.4)<1e-8 && cars[1].v===30 && Math.abs(cars[2].v-25.6)<1e-8)
assert.ok(read(0)[15]&&read(2)[15])
frame(.05)
assert.equal(read(0)[17],0)
cars[1].lift=2
frame(.2)
assert.equal(read(0)[10],0)
cars[1].lift=0
Object.assign(cars[0],{distance:length-2,v:40})
Object.assign(cars[1],{distance:1.9,v:20})
frame(.05)
assert.ok(read(0)[18]&&read(0)[16])
cars[1].x=4
frame(.05)
cars[1].x=2
cars[1].distance=length-2
frame(.05)
assert.ok(read(0)[11]<0 && !read(0)[18] && read(0)[16])
frame(.1)
assert.ok(read(0)[17]&&!read(0)[16])
read(0)[8]=.26
assert.ok(wasm.road_pairs(pairs,length,.05))
assert.equal(read(0)[17],0)
assert.equal(wasm.road_pairs(new Float64Array(12),length,.05),false)
console.log('contacts: chain, cooldown, height, lap boundary, side, sustained, stale OK')
