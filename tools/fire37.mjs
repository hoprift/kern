import assert from 'node:assert/strict'
import {Group,Ray,Vector3} from '../../shooter/node_modules/three/build/three.module.js'
import {createAvatar} from '../../shooter/avatar.js'
import {createSight} from '../../shooter/sight.js'
import {createMovement} from '../../shooter/movement.js'
import {createLoadout,damageAt,catalog} from '../../shooter/gameplay.js'
import {loadNodeRuntime} from './node-runtime.ts'
import {characterArray} from '../packages/engine-runtime/src/character.ts'
import {EngineBridge} from '../packages/engine-runtime/src/engine-bridge.ts'
import {directionalProfile,directionalInput} from '../packages/engine-runtime/src/sdk.ts'
import {append} from './faces37.mjs'

const runtime=await loadNodeRuntime()
const engine=new EngineBridge(runtime,0,120), w=engine.raw
const p=new Float64Array(41), faces=new Float64Array(100000), ray=new Float64Array(14)
const inventory=createLoadout(), target=createAvatar(0,false), sight=createSight([],new Group())
const box={min:{x:-2,y:0,z:13},max:{x:2,y:1.35,z:15}}
const player=createMovement([box])
player.position.z=15.4
w.add_static_box(0,-.5,0,20,.5,30,0)
w.add_static_box(0,.675,14,2,.675,1,0)
const id=w.spawn_character(0,0,15.4,0,characterArray(directionalProfile))
for(const [slot,index] of [1,0].entries()){
    const item=catalog[index]
    p.set([item.max,item.draw,item.reload,item.interval,item.body,item.head,item.falloffStart,item.falloffEnd,item.minFactor],18+slot*9)
}
let hp=200,shots=0,hits=0,kills=0,max=0,climb=0,swaps=0,checks=0
const begin=performance.now()
try{
    for(let t=0;t<360;t++){
        const keys=new Set(t===0?['KeyW','Space']:t<60?[]:['KeyW'])
        player.update(1/120,keys,0)
        const input=directionalInput({x:0,y:+keys.has('KeyW'),actions:t===0?2:0})
        w.set_input(input.x,input.y,input.actions|256|(keys.has('KeyW')?512:0))
        w.step()
        const pos=w.entity_info(id)
        max=Math.max(max,player.position.distanceTo(new Vector3(...pos.slice(0,3))))
        if(process.argv.includes('--trace')&&t%10===0)console.log(t,...player.position.toArray(),...pos.slice(0,3))
        if(t===0||hp===0){
            inventory.restart()
            for(let i=0;i<2;i++)p.set([100,100,i?0:kills,0,inventory.ammoAt(0),inventory.ammoAt(1),1,0,0],9*i)
            hp=200
        }
        const swap=t===15||t===185
        if(swap){assert.ok(inventory.switchTo(1-inventory.slot));swaps++}
        inventory.update(1/120)
        p[36]=swap?inventory.slot+1:0
        target.root.position.set(Math.sin(t*.04)*1.6,0,-6)
        target.update({dt:1/120,speed:5,grounded:true,vertical:0,aim:0,mantle:0,pitch:0})
        target.root.updateMatrixWorld(true)
        if(t%3===0){
            const origin=player.position.clone().add(new Vector3(0,1.58,0))
            const aim=target.root.position.clone().add(new Vector3(t%120===60?2:0,1.15,0))
            const dir=aim.clone().sub(origin).normalize()
            const ref=sight.trace(new Ray(origin,dir),origin,[{bot:target}])
            let at=0
            for(const mesh of target.hitMeshes)if(mesh.visible&&mesh.parent.visible)
                at=append(faces,at,mesh.geometry,mesh.matrixWorld,mesh.parent.name==='head'?2:1)
            assert.ok(at<=faces.length)
            ray.set([...origin,...dir,...origin,1])
            assert.ok(runtime.wasm.shot_batch(faces.subarray(0,at),ray))
            assert.equal(ray[13],ref.victim?ref.head?2:1:0)
            checks++
            if(t%60===0&&!swap&&inventory.shoot()){
                shots++
                p[38]=origin.distanceTo(target.root.position)
                p[36]=4+ray[13]
                if(ref.victim){
                    hits++
                    hp=Math.max(0,hp-damageAt(inventory.index,p[38],ref.head))
                    if(!hp)kills++
                }
            }
        }
        if(player.mantle&&p[36])climb++
        assert.ok(runtime.wasm.duel_tick(p))
        assert.deepEqual([p[9]+p[10],p[2],p[3],p[4],p[5]],[hp,kills,inventory.slot,inventory.ammoAt(0),inventory.ammoAt(1)])
    }
    console.log(JSON.stringify({max,checks,climb,shots,hits,swaps,kills,ms:performance.now()-begin}))
    assert.ok(climb&&shots>hits&&hits>=2&&Number.isFinite(max))
}finally{engine.dispose()}
