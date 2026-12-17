import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Box3,BoxGeometry,Group,Mesh,Ray,Vector3} from '../../shooter/node_modules/three/build/three.module.js'
import {createSight} from '../../shooter/sight.js'
import {observeShot} from '../packages/engine-runtime/src/shot.ts'
import {EngineBridge} from '../packages/engine-runtime/src/engine-bridge.ts'
import {loadNodeRuntime} from './node-runtime.ts'

const runtime=await loadNodeRuntime()
function compare(name,boxes,rays){
    const walls=new EngineBridge(runtime,0,120),targets=new EngineBridge(runtime,0,120)
    const root=new Group(),hitMeshes=[],ids=new Map()
    try{
        const bounds=boxes.map(({c,s})=>{
            walls.raw.add_static_box(...c,...s.map(v=>v/2),0)
            return new Box3().setFromCenterAndSize(new Vector3(...c),new Vector3(...s))
        })
        const sight=createSight(bounds,new Group())
        for(const [part,y,height] of [['body',.8,1.3],['head',1.68,.4]]){
            const group=new Group(),mesh=new Mesh(new BoxGeometry(.6,height,.5))
            group.name=part
            mesh.position.set(0,y,10)
            group.add(mesh);root.add(group);hitMeshes.push(mesh)
            ids.set(targets.raw.add_static_box(0,y,10,.3,height/2,.25,0),part)
        }
        let max=0,blocked=0
        const hits={body:0,head:0,miss:0}
        for(const [origin,direction,eye] of rays){
            const ray=new Ray(new Vector3(...origin),new Vector3(...direction).normalize())
            const original=sight.trace(ray,eye&&new Vector3(...eye),[{bot:{root,hitMeshes}}])
            const predicted=observeShot(walls.raw,targets.raw,origin,direction,eye)
            const label=original.victim?(original.head?'head':'body'):'miss'
            assert.equal(predicted.blocked,original.blocked)
            assert.equal(predicted.target===null?'miss':ids.get(predicted.target),label)
            hits[label]++
            if(predicted.blocked)blocked++
            max=Math.max(max,original.impact.distanceTo(new Vector3(...predicted.impact)))
        }
        console.log(JSON.stringify({name,count:rays.length,hits,blocked,max}))
        assert.ok(max<.001)
        return {blocked,hits}
    }finally{
        for(const mesh of hitMeshes){mesh.geometry.dispose();mesh.material.dispose()}
        walls.dispose();targets.dispose()
    }
}
const rays=[.8,1.68,2.4].map(y=>[[0,y,17],[0,0,-1]])
const clear=compare('clear',[],rays)
assert.deepEqual(clear.hits,{body:1,head:1,miss:1})
const wall={c:[0,1,16],s:[1,2,.2]}
assert.equal(compare('wall',[wall],rays).hits.miss,3)
assert.equal(compare('shoulder',[wall],[[[0,2.6,17],[0,-.92,-7],[0,1.3,17]]]).blocked,1)
for(const map of ['momiji','frostwerk']){
    const {colliders}=JSON.parse(readFileSync(new URL('../../shooter/public/worlds/'+map+'/colliders.json',import.meta.url)))
    assert.ok(colliders.every(c=>c.shape==='box'&&!c.trigger&&!c.tilt&&!c.yaw&&!c.q))
    const sweep=Array.from({length:360},(_,i)=>[[0,1.68,17],[Math.sin(i*Math.PI/180),0,-Math.cos(i*Math.PI/180)]])
    compare(map,[...colliders,{c:[0,-.5,0],s:[100,1,100]}],[...rays,...sweep])
}
