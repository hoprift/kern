import assert from 'node:assert/strict'
import {createMovement} from '../../shooter/movement.js'
import {createLoadout,damageAt,catalog,choices} from '../../shooter/gameplay.js'
import {EngineBridge} from '../packages/engine-runtime/src/engine-bridge.ts'
import {characterArray} from '../packages/engine-runtime/src/character.ts'
import {directionalProfile,directionalInput} from '../packages/engine-runtime/src/sdk.ts'
import {loadNodeRuntime} from './node-runtime.ts'
const runtime=await loadNodeRuntime()
function platform(){
    const engine=new EngineBridge(runtime,0,120), w=engine.raw
    try{
        w.add_static_box(0,-.5,0,20,.5,20,0)
        const lift=w.add_static_box(0,.8,0,1.5,.2,1.5,0)
        const id=w.spawn_character(0,1,0,0,characterArray(directionalProfile))
        const actor=()=>w.entity_info(id)
        w.step()
        for(let t=0;t<240;t++){
            const d=t<120?.01:-.01
            assert.ok(w.move_platform(lift,d,d,0))
            w.step()
            const expected=t<120?(t+1)*.01:(239-t)*.01
            assert.ok(Math.abs(actor()[0]-expected)<.0001 && Math.abs(actor()[1]-1-expected)<.0001)
        }
        const roof=w.add_static_box(0,3,0,1,.1,1,0)
        assert.ok(!w.move_platform(lift,0,.12,0))
        assert.ok(w.remove_static(roof))
        assert.ok(!w.move_platform(lift,0,1,0))
        assert.ok(!w.move_platform(lift,NaN,0,0))
        w.set_input(0,0,2)
        w.step()
        assert.ok(actor()[1]>1.01)
        assert.ok(w.move_platform(lift,.08,0,0))
        assert.ok(Math.abs(actor()[0])<.001)
        w.set_input(0,0,0)
        for(let i=0;i<130;i++)w.step()
        assert.ok(Math.abs(actor()[1]-1)<.001)
        const door=w.add_static_box(2,1,-3,.5,1,.1,0)
        assert.equal(w.raycast(0,1.5,0,0,0,-1,6).length,0)
        for(let i=0;i<20;i++){assert.ok(w.move_platform(door,-.1,0,0));w.step()}
        assert.equal(w.raycast(0,1.5,0,0,0,-1,6)[0],door)
        assert.ok(w.remove_static(door))
        assert.ok(!w.move_platform(door,.01,0,0))
        return Array.from(actor())
    }finally{engine.dispose()}
}
assert.deepEqual(platform(),platform())
console.log('platform: carry, ceiling stop, jump, landing and moving cover OK')

// Both controllers see the same gate trajectory. Only the original owns its actor.
function gate(){
    const engine=new EngineBridge(runtime,0,120), w=engine.raw
    try{
        const box={min:{x:1,y:0,z:13.9},max:{x:3,y:3,z:14.1}}
        const actor=createMovement([box]), keys=new Set(['KeyW'])
        w.add_static_box(0,-.5,0,20,.5,30,0)
        const id=w.spawn_character(0,0,18,0,characterArray(directionalProfile))
        const door=w.add_static_box(2,1.5,14,1,1.5,.1,0)
        const input=directionalInput({x:0,y:1,actions:0})
        let max=0
        for(let i=0;i<300;i++){
            const dx=i<40?-.05:i>=140&&i<180?.05:0
            box.min.x+=dx;box.max.x+=dx
            if(dx)assert.ok(w.move_platform(door,dx,0,0))
            actor.update(1/120,keys,0)
            w.set_input(input.x,input.y,input.actions|256|512)
            w.step()
            const p=w.entity_info(id)
            max=Math.max(max,Math.hypot(p[0]-actor.position.x,p[1]-actor.position.y,p[2]-actor.position.z))
            if(i===130)assert.ok(p[2]>14.4&&p[2]<14.5)
        }
        assert.ok(actor.position.z<12 && w.entity_info(id)[2]<12)
        console.log(JSON.stringify({gateMax:max}))
        assert.ok(max<.001)
    }finally{engine.dispose()}
}
gate()

function duel(pair){
    const p=new Float64Array(41)
    const score=[0,0]
    const players=[createLoadout(),createLoadout()]
    for(const a of players)assert.ok(a.equip(pair))
    for(const [slot,index] of pair.entries()){
        const w=catalog[index]
        p.set([w.max,w.draw,w.reload,w.interval,w.body,w.head,w.falloffStart,w.falloffEnd,w.minFactor],18+slot*9)
    }
    let shots=0,switches=0,reloads=0,ticks=0
    for(let round=0;round<5;round++){
        const hp=[100,100],shield=[100,100],winner=round%2
        for(const [i,a] of players.entries()){
            a.restart()
            p.set([100,100,score[i],0,a.ammoAt(0),a.ammoAt(1),1,0,0],i*9)
        }
        for(let t=0;t<4000 && hp.every(Boolean);t++){
            ticks++
            p[38]=[8,23,34,40,18][round]
            for(const [i,a] of players.entries()){
                const action=t===0?4:t===8?3:t===300?2:t===500?1:
                    t>=370 && (t-370)%150===0?(i===winner?(t===370?5:6):4):0
                p[36+i]=action
                if(action===1||action===2){assert.ok(a.switchTo(action-1));switches++}
                a.update(1/120)
                if(action===3){assert.ok(a.refill());reloads++}
                if(action>=4 && a.shoot()){
                    shots++
                    if(action>4){
                        const target=1-i
                        const points=damageAt(a.index,p[38],action===6)
                        const absorbed=Math.min(shield[target],points)
                        shield[target]-=absorbed
                        hp[target]=Math.max(0,hp[target]-points+absorbed)
                        if(!hp[target]){score[i]++;if(i===0)p[37]=0;break}
                    }
                }
            }
            assert.ok(runtime.wasm.duel_tick(p))
            for(const [i,a] of players.entries()){
                const expected=[hp[i],shield[i],score[i],a.slot,a.ammoAt(0),a.ammoAt(1),a.draw,a.reload]
                for(const [j,value] of expected.entries())assert.ok(Math.abs(value-p[i*9+j])<1e-8,
                    JSON.stringify({pair,round,t,i,j,value,kern:p[i*9+j]}))
            }
        }
        assert.equal(hp[1-winner],0)
    }
    assert.deepEqual(score,[3,2])
    console.log(JSON.stringify({pair,score,ticks,shots,switches,reloads}))
}
for(const a of choices[0])for(const b of choices[1])duel([a,b])
