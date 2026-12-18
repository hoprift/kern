// Count actual matrix and frustum work without relying on wall-clock timing.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../../racing/node_modules/three/build/three.module.js'
import {viewModels} from '../../shooter/view-models.js'
import {createWeapon} from '../../shooter/arsenal.js'
import {knife} from '../../shooter/gameplay.js'

const hands=new T.Scene(),socket=new T.Group()
const models=[0,1,knife].map(i=>({fp:createWeapon(i,true),tp:createWeapon(i,false)}))
function countUpdates(root){
 let updates=0
 const restore=[]
 root.traverse(node=>{
  const update=node.updateMatrix
  restore.push(()=>{node.updateMatrix=update})
  node.updateMatrix=function(){updates++;return update.call(this)}
 })
 try{root.updateMatrixWorld(true)}finally{for(const reset of restore)reset()}
 return updates
}
for(const {fp} of models)hands.add(fp.root)
const all=countUpdates(hands)
for(const {fp} of models)fp.root.removeFromParent()
const mount=viewModels(hands,socket)
mount.select(models[0],false)
const one=countUpdates(hands)
assert.ok(one<all)
console.log({all,one})

async function run(path){
 const {prepareForma,formaAssets}=await import(path+'/forma-assets.js')
 const {formaScenery}=await import(path+'/sole-forma.js')
 await prepareForma('alpine',async url=>new Response(await readFile(url)))
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,500)
 const name=Object.keys(formaAssets('alpine')).find(key=>formaAssets('alpine')[key].lods?.[0]?.position?.length)
 const props=formaScenery('alpine',scene)
 for(let i=0;i<1000;i++)props.place(name,(i%31-15)*4,0,-10-Math.floor(i/31)*7,0,.1,.1,.1)
 const refresh=props.finish()
 let tests=0
 const check=T.Frustum.prototype.intersectsSphere
 T.Frustum.prototype.intersectsSphere=function(sphere){tests++;return check.call(this,sphere)}
 const frames=[]
 try{
  for(let i=0;i<120;i++){
   camera.position.z=Math.floor(i/2)
   if(i===90){camera.fov=75;camera.updateProjectionMatrix()}
   refresh(camera)
   frames.push(scene.children.map(mesh=>Array.from(mesh.instanceMatrix.array.subarray(0,mesh.count*16))))
  }
 }finally{T.Frustum.prototype.intersectsSphere=check}
 return {tests,frames}
}
const old=await run('../.engine/phase67/racing'),now=await run('../../racing')
assert.deepEqual(old.frames,now.frames)
assert.ok(old.tests>0&&now.tests===old.tests/2)
console.log({before:old.tests,after:now.tests})
