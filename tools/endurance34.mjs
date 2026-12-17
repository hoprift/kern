import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createMovement} from '../../shooter/movement.js'
import {loadNodeRuntime} from './node-runtime.ts'
import {EngineBridge} from '../packages/engine-runtime/src/engine-bridge.ts'
import {characterArray} from '../packages/engine-runtime/src/character.ts'
import {directionalProfile,directionalInput} from '../packages/engine-runtime/src/sdk.ts'

const runtime=await loadNodeRuntime()
const ticks=120000
for(const map of ['momiji','frostwerk']){
    const {colliders}=JSON.parse(readFileSync(new URL('../../shooter/public/worlds/'+map+'/colliders.json',import.meta.url)))
    const engine=new EngineBridge(runtime,0,120), w=engine.raw
    try{
        const boxes=colliders.map(({c:[x,y,z],s})=>{
            const [a,b,d]=s.map(v=>v/2)
            w.add_static_box(x,y,z,a,b,d,0)
            return {min:{x:x-a,y:y-b,z:z-d},max:{x:x+a,y:y+b,z:z+d}}
        })
        w.add_static_box(0,-.5,0,20,.5,25,0)
        for(const side of [-1,1]){
            w.add_static_box(0,0,side*21.5,20,40,.5,0)
            w.add_static_box(side*16.5,0,0,.5,40,25,0)
        }
        const player=createMovement(boxes,-21)
        player.position.z=17
        const id=w.spawn_character(0,0,17,0,characterArray({...directionalProfile,crouch_height:1.18}))
        let originalMs=0,kernMs=0,max=0,memory=0
        for(let i=0;i<ticks;i++){
            const t=i%480,forward=t<240,jump=t%240===125,slide=t%240>=55&&t%240<80
            const keys=new Set([forward?'KeyW':'KeyS','ShiftLeft'])
            if(jump)keys.add('Space')
            if(slide)keys.add('KeyC')
            const input=directionalInput({x:0,y:forward?1:-1,actions:4|(jump?2:0)|(slide?8:0)})
            const start=performance.now()
            player.update(1/120,keys,0)
            const middle=performance.now()
            w.set_input(input.x,input.y,input.actions|256|(forward?512:0))
            w.step()
            const p=w.entity_info(id)
            const end=performance.now()
            originalMs+=middle-start
            kernMs+=end-middle
            max=Math.max(max,Math.hypot(p[0]-player.position.x,p[1]-player.position.y,p[2]-player.position.z))
            if(i===1199)memory=runtime.memory.buffer.byteLength
        }
        assert.ok(Number.isFinite(max))
        assert.equal(runtime.memory.buffer.byteLength,memory)
        console.log(JSON.stringify({map,ticks,originalMs,kernMs,max,memory}))
    }finally{engine.dispose()}
}
