import test from 'node:test'
import assert from 'node:assert/strict'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'
import { EngineBridge } from '../src/engine-bridge.ts'
import { characterArray } from '../src/character.ts'
import { spawnCarBody } from '../src/physics.ts'

const rt = await loadNodeRuntime()
function scene(run: (w: EngineBridge['raw']) => void) {
    const sim = new EngineBridge(rt, 0)
    try {
        sim.raw.set_motion_options(true, true)
        run(sim.raw)
    } finally { sim.dispose() }
}

test('fast ball clips the rim of a thin wall even when its centre ray misses', () => scene(w => {
    w.add_static_box(0,0,0,0.01,1,1,0)
    const id = w.spawn(-5,1.08,0,1)
    w.set_collider_sphere(id,0.1,0,false)
    w.set_body(id,0,1,0,0,0,0)
    w.set_velocity(id,1200,0,0)
    w.step()
    assert.ok(w.entity_info(id)[11] > 1)
}))

test('a vehicle follows the normal of a ramp and accelerates downhill', () => scene(w => {
    w.add_static_obb(0,-0.1,0,6,0.1,6,0,0,Math.sin(0.15),Math.cos(0.15))
    const car = spawnCarBody(w,0,0,0)
    w.step()
    const info = w.entity_info(car)
    assert.ok(Math.abs(info[5]-Math.sin(0.15))<0.001 && info[10]<0)
}))

test('heightfield tilt and ride height', () => scene(w => {
    assert.ok(w.set_terrain(2,2,4,-2,-2,[0,1,0,1],[]))
    const id = w.spawn_vehicle(0,1,0,0)
    w.step()
    const info = w.entity_info(id)
    assert.ok(info[5]>0.1 && Math.abs(info[1]-1)<0.01)
}))

test('tilted moving platform keeps feet on the top plane', () => scene(w => {
    const height=0.25/Math.cos(0.3)
    const actor=w.spawn_character(0,height,0,0,characterArray())
    const id=w.spawn(0,0,0,1)
    w.set_collider_obb(id,[3,0.25,3,0,0,Math.sin(0.15),Math.cos(0.15)])
    w.set_body(id,1,1,0.5,0,0,0)
    w.set_velocity(id,1,0,0)
    for(let i=0;i<60;i++) w.step()
    const info=w.entity_info(actor)
    assert.ok(Math.abs(info[0]-1)<0.002 && Math.abs(info[1]-height)<0.002)
}))

test('a low-grip floor increases braking distance', () => {
    function stop(grip:number) {
        let distance=0
        scene(w=>{
            const floor=w.add_static_box(0,-0.5,0,30,0.5,30,0)
            const id=w.spawn_character(0,0,0,0,characterArray())
            w.set_input(1,0,0)
            for(let i=0;i<60;i++) w.step()
            const x=w.entity_info(id)[0]
            w.set_static_material(floor,grip,0)
            w.set_input(0,0,0)
            for(let i=0;i<30;i++) w.step()
            distance=w.entity_info(id)[0]-x
        })
        return distance
    }
    assert.ok(stop(0.05)>stop(1)+0.5)
})

test('resting bodies sleep and wake on impulses and removed supports', () => scene(w=>{
    w.add_static_box(0,-0.5,0,10,0.5,10,0)
    const id=w.spawn(0,0.5,0,1)
    w.set_collider_sphere(id,0.5,0,false)
    w.set_body(id,0,1,0,0,1,0)
    for(let i=0;i<60;i++) w.step()
    assert.equal(w.sleeping_count(),1)
    w.apply_loads([id,0,1,0,0,0.5,0],false)
    assert.equal(w.sleeping_count(),0)
    for(let i=0;i<90;i++) w.step()
    assert.equal(w.sleeping_count(),1)
    w.clear_statics()
    w.step()
    assert.ok(w.entity_info(id)[1]<0.5)
}))
