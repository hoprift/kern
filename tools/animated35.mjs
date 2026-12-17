import assert from 'node:assert/strict'
import {BoxGeometry,Group,InstancedMesh,Matrix4,MeshBasicMaterial,Ray,Vector3} from '../../shooter/node_modules/three/build/three.module.js'
import {createAvatar} from '../../shooter/avatar.js'
import {createSight} from '../../shooter/sight.js'
import {loadNodeRuntime} from './node-runtime.ts'

const {wasm}=await loadNodeRuntime()
const point=new Vector3()
function append(out,at,geometry,matrix,tag){
    const vertices=geometry.attributes.position,index=geometry.index
    for(let i=0;i<(index||vertices).count;i++){
        if(i%3===0)out[at++]=tag
        point.fromBufferAttribute(vertices,index?index.getX(i):i).applyMatrix4(matrix).toArray(out,at)
        at+=3
    }
    return at
}
const faces=new Float64Array(100000),rays=new Float64Array(14*63)
for(const low of [false,true]){
    const avatar=createAvatar(0,low), props=new Group()
    const door=new InstancedMesh(new BoxGeometry(.65,2,.15),new MeshBasicMaterial(),1)
    props.add(door)
    avatar.root.position.z=-6
    const hits=[0,0,0,0,0]
    let max=0,frames=0
    for(const mode of ['run','slide','jump','aim','mantle']){
        for(let i=0;i<24;i++){
            const t=i/24
            avatar.update({dt:1/60,speed:mode==='run'?7:3,slide:mode==='slide',grounded:mode!=='jump',
                vertical:mode==='jump'?6-12*t:0,aim:+(mode==='aim'),mantle:mode==='mantle'?t:0,pitch:.16*Math.sin(i)})
            if(i%3)continue
            avatar.root.position.y=mode==='jump'?t*(1-t)*2:0
            avatar.root.rotation.y=.6*Math.sin(t*6)
            avatar.root.updateMatrixWorld(true)
            const transform=new Matrix4().makeTranslation(3*t-1.5,1.05,-.85)
            door.setMatrixAt(0,transform)
            const sight=createSight([],props)
            let at=append(faces,0,door.geometry,transform,3)
            for(const mesh of avatar.hitMeshes){
                if(!mesh.visible||!mesh.parent.visible)continue
                at=append(faces,at,mesh.geometry,mesh.matrixWorld,mesh.parent.name==='head'?2:1)
            }
            assert.ok(at<=faces.length)
            const originals=[]
            for(let j=0;j<63;j++){
                const origin=new Vector3(0,1.58,0)
                const dir=new Vector3((j%7-3)*.125,.11+Math.floor(j/7)*.244-1.58,-6).normalize()
                const eye=new Vector3(.43,1.44,0)
                rays.set([...origin,...dir,...eye,1],14*j)
                const result=sight.trace(new Ray(origin,dir),eye,[{bot:avatar}])
                originals.push(result)
            }
            assert.ok(wasm.shot_batch(faces.subarray(0,at),rays))
            for(const [j,result] of originals.entries()){
                const tag=result.blocked?4:result.victim?result.head?2:1:result.impact.z> -1.1?3:0
                const error=point.fromArray(rays,14*j+10).distanceTo(result.impact)
                max=Math.max(max,error)
                assert.equal(rays[14*j+13],tag,JSON.stringify({low,mode,i,j,tag,error}))
                hits[tag]++
            }
            frames++
        }
    }
    console.log(JSON.stringify({low,frames,hits,max}))
    assert.ok(max<.001&&hits.every(n=>n>0))
    door.geometry.dispose();door.material.dispose();door.dispose()
}
