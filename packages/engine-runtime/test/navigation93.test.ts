import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {buildSandbox} from '../src/physics.ts';
import {readPatrol} from '../src/patrol.ts';

const runtime=await loadNodeRuntime();
for(const hz of [60,120]) test('passages: detour, isolation, breach and replay at '+hz+' Hz',()=>{
  const engine=new EngineBridge(runtime,0,hz);
  const raw=engine.raw;
  function run(){
    raw.reset();
    const {crate,vehicle,gate}=buildSandbox(raw,'navigation').passages!;
    function route(seconds:number) {
      for(let i=0;i<seconds*hz;i++) raw.step();
      const state=readPatrol(raw,runtime.memory,true)!;
      const nav=state.guards[0].navigation!;
      const crossings=Array.from(nav.path).filter((_,i,d)=>i%2===1 && d[i-1]===0);
      return {crossings,partial:nav.partial};
    }
    assert.equal(readPatrol(raw,runtime.memory)!.cells,undefined);
    assert.deepEqual(route(.1),{crossings:[4],partial:false});
    raw.apply_impulse(crate,-146,0,0);
    assert.deepEqual(route(2),{crossings:[-8],partial:false});
    raw.apply_impulse(vehicle,12000,0,0);
    assert.deepEqual(route(2),{crossings:[],partial:true});
    raw.apply_impulse(gate,130,0,0);
    assert.deepEqual(route(1),{crossings:[0],partial:false});
    assert.equal(raw.entity_count,14);
    return raw.state_hash();
  }
  try {assert.equal(run(),run());} finally {engine.dispose();}
});
