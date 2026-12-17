import assert from 'node:assert/strict'
import {createPilot} from '../examples/web-demo/shadow/pilot40.mjs'
import {instrumentDriving,instrumentPilot,instrumentAction} from '../examples/web-demo/shadow/overlay40.mjs'

for(const patch of [instrumentDriving,instrumentPilot,instrumentAction])
    assert.throws(()=>patch('unexpected version'),/Racing-Adapter/)

for(const fps of [30,60,144]){
    const car={distance:0,x:0,v:0,lateral:0,yaw:0,yawRate:0,steer:0,slip:0,lift:0}
    const errors=[]
    const pilot=createPilot(e=>errors.push(e.message))
    pilot.reset(car,{laps:3})
    for(let i=0;i<fps;i++){
        pilot.frame(car,1/fps,dt=>{
            assert.equal(dt,1/120)
            pilot.begin(car)
            car.distance++
        },()=>true)
        const saved=car.distance
        pilot.render(car,()=>assert.ok(Math.abs(car.distance-saved)<=1))
        assert.equal(car.distance,saved)
    }
    assert.equal(car.distance,120)
    assert.equal(pilot.status().ticks,120)
    assert.throws(()=>pilot.render(car,()=>{throw Error('draw')}),/draw/)
    assert.equal(car.distance,120)
    pilot.frame(car,1/120,()=>{throw Error('simulation')},()=>true)
    pilot.frame(car,1/120,()=>assert.fail('after stop'),()=>true)
    assert.deepEqual(errors,['simulation'])
    assert.equal(pilot.status().authority,'stopped')
    assert.equal(pilot.stop,undefined)
    assert.equal(pilot.resume,undefined)
}
console.log('120 Hz, interpolation, stop and adapter guards OK')
