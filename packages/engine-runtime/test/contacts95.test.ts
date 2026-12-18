import test from 'node:test';
import assert from 'node:assert/strict';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {buildSandbox} from '../src/physics.ts';

const runtime=await loadNodeRuntime();
for(const hz of [60,120]) test('compound opening, edge sweep, material rules and diagnostics at '+hz+' Hz',()=>{
  const engine=new EngineBridge(runtime,0,hz);
  const r=engine.raw;
  function run(trace:boolean,mode:number){
    r.reset();
    const {edge,frame,through,strike,drops,center}=buildSandbox(r,'lab').lab!;
    assert.ok(Math.abs(center[0]+2/3)<1e-5);
    assert.ok(!r.set_breakable(frame,20));
    assert.ok(!r.set_material_rules(0,4));
    assert.ok(r.set_material_rules(0,mode));
    r.trace_contacts(trace);
    r.step();
    assert.ok(Math.abs(r.entity_info(edge)[2]+2.49)<.001);
    const count=r.sync_contacts();
    if(trace){
      const samples=new Float32Array(runtime.memory.buffer,r.contacts_ptr(),9*count);
      assert.ok(samples.every(Number.isFinite));
      let clipped=false;
      const feet=new Set<string>();
      for(let j=0;j<samples.length;j+=9){
        if(samples[j+8]>1700){
          assert.ok(samples[j]>=5.099 && samples[j]<=5.201);
          clipped=true;
        }
        if(Math.abs(samples[j+1])<.001 && Math.abs(samples[j])<3 && Math.abs(samples[j+2])<1)
          feet.add(samples[j].toFixed(2)+','+samples[j+2].toFixed(2));
      }
      assert.ok(clipped);
      assert.ok(feet.size>=8);
    }else assert.equal(count,0);
    let height=0;
    for(let i=1;i<hz*1.5;i++){
      r.step();
      if(i>=hz)height=Math.max(height,r.entity_info(drops[1])[1]);
    }
    assert.ok(r.entity_info(through)[2]<-5);
    assert.ok(r.entity_info(strike)[2]>0);
    assert.ok(r.entity_info(drops[0])[1]<.71);
    return {hash:r.state_hash(),height};
  }
  try{
    const standard=run(true,0);
    assert.deepEqual(standard,run(false,0));
    assert.ok(standard.height>2.9);
    assert.ok(run(true,1).height<.71);
    const average=run(true,2);
    assert.ok(average.height>.71 && average.height<standard.height);
  }finally{engine.dispose();}
});
