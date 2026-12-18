// Run from Kern with the Phase 66 snapshots used by graphics-bench.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Vector3} from '../../racing/node_modules/three/build/three.module.js'

globalThis.document={createElement:()=>({getContext:()=>({
 createRadialGradient:()=>({addColorStop(){}}),fillRect(){},fillText(){}
})})}
const point=new Vector3(0,1,0)
async function setup(dir){
 const {prepareForma}=await import(dir+'/racing/forma-assets.js')
 const {car}=await import(dir+'/racing/car.js')
 await prepareForma('fleet',async url=>new Response(await readFile(url)))
 const player=car(0xffffff,true)
 const {tyreMarks}=await import(dir+'/racing/effects.js')
 let geometry
 const skid=tyreMarks({add(mesh){geometry=mesh.geometry}})
 const {impactCloud}=await import(dir+'/shooter/feedback.js')
 const cloud=impactCloud()
 const input={steer:0,distance:0,landing:0,time:1,bodyRoll:.12,boost:false}
 function move(i){
  input.steer=Math.sin(i*.012)
  input.distance=i*.17
  player.userData.animate(input)
 }
 function matrices(){
  return player.getObjectsByProperty('isInstancedMesh',true).flatMap(mesh=>Array.from(mesh.instanceMatrix.array))
 }
 function impact(){
  cloud.emit(point,7,0xfefefe,1)
  cloud.update(.01,1,point)
  assert.equal(cloud.mesh.count,7)
  const bytes=[cloud.mesh.instanceMatrix,cloud.mesh.instanceColor].reduce((sum,a)=>
   sum+(a.updateRanges.length?a.updateRanges.reduce((n,r)=>n+4*r.count,0):a.array.byteLength),0)
  cloud.reset()
  return bytes
 }
 return {skid,geometry,move,matrices,impact,stationary:()=>player.userData.animate(input),idle:()=>cloud.update(.01,1,point)}
}
const versions=[await setup('../.engine/phase66'),await setup('../..')]
// Simulate a draw every third tick, including two wraps, a jump and a reset.
const shadow=new Float32Array(versions[1].geometry.attributes.position.array.length)
for(let i=0;i<810;i++){
 const car=i===760?null:{distance:i*.2,x:0,yaw:.13,slip:.42,air:i===370}
 for(const v of versions)v.skid(car)
 if(i%3!==2)continue
 const [a,b]=versions.map(v=>v.geometry)
 const attr=b.attributes.position
 for(const {start,count} of attr.updateRanges){
  assert.ok(start+count<=shadow.length)
  shadow.set(attr.array.subarray(start,start+count),start)
 }
 attr.clearUpdateRanges()
 assert.deepEqual(a.drawRange,b.drawRange)
 assert.deepEqual(shadow,a.attributes.position.array)
}
let delta=0
for(let i=0;i<240;i++){
 const [a,b]=versions.map(v=>{v.move(i);return v.matrices()})
 assert.ok(a.length>=192&&a.length===b.length)
 for(let j=0;j<a.length;j++)delta=Math.max(delta,Math.abs(a[j]-b[j]))
}
assert.ok(delta<1e-5)
console.log({delta,impactBytes:versions.map(v=>v.impact())})
for(const task of ['move','stationary','idle']){
 const times=[[],[]],n=task==='idle'?100000:12000
 for(let round=0;round<12;round++){
  for(const index of round%2?[1,0]:[0,1]){
   const run=versions[index][task]
   const start=performance.now()
   for(let i=0;i<n;i++)run(i)
   if(round>=3)times[index].push((performance.now()-start)*1000/n)
  }
 }
 console.log(task,'us',times.map(a=>a.sort((x,y)=>x-y)[4]))
}
