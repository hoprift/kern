import test from 'node:test';
import assert from 'node:assert/strict';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {buildSandbox} from '../src/physics.ts';
import {jointBuffer,JOINT_STRIDE} from '../src/joints.ts';

const runtime=await loadNodeRuntime();
for(const hz of [60,120]) test('Joint rig and reproducible failure at '+hz+' Hz',()=>{
  const r=new EngineBridge(runtime,0,hz).raw;
  const read=()=>jointBuffer(r,runtime.memory);
  function run(){
    r.reset();
    assert.equal(read().length,0);
    const {loads,mounts}=buildSandbox(r,'joints').rig!;
    const before=r.state_hash();
    assert.equal(r.add_joint(mounts[1],loads[1],1,new Float32Array(12)),0);
    assert.equal(r.add_joint(99999,loads[0],0,new Float32Array(12)),0);
    assert.equal(r.state_hash(),before);
    assert.equal(read().length,4*JOINT_STRIDE);
    let angle=0;
    for(let i=0;i<5*hz;i++){
      if(i===hz)r.apply_impulse(loads[0],6,0,0);
      r.step();
      const d=read();
      assert.ok(d.every(Number.isFinite));
      assert.ok(d[17]<1e-5);
      angle=Math.max(angle,Math.abs(d[31]));
      assert.equal(d[56],0);
      assert.ok(d[71]<2.62);
    }
    assert.ok(angle>.7 && angle<.81);
    assert.ok(Math.abs(read()[53]-(2.1+3*9.81/55))<.04);
    r.apply_impulse(loads[3],0,-36,0);
    for(let i=0;i<hz;i++)r.step();
    assert.equal(read()[56],1);
    assert.ok(Math.hypot(...read().slice(68,71))>160);
    assert.ok(Math.abs(r.entity_info(loads[3])[1]-.54)<.05);
    const hash=r.state_hash();
    assert.ok(r.remove_joint(4));
    assert.ok(r.despawn(mounts[1]));
    r.step();
    assert.equal(read().length,2*JOINT_STRIDE);
    return hash;
  }
  assert.equal(run(),run());
});
