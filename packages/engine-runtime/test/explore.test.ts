import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blendGait } from '../src/animation/blend.ts';
import { touringParams, defaultParamArray } from '../src/vehicle-params.ts';
import { ReferenceVehicles } from '../src/vehicle-reference.ts';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';

test('gait blend retains jump weight and aligns clip phases',()=>{
  const base={weight:.8,time:.5,timeScale:1,state:'walk',clip:'Walk'};
  const layers=blendGait([base,{...base,state:'jump',clip:'Jump',weight:.2}],4.75,
    new Map([['Idle',1],['Walk',1],['Run',.6]]));
  assert.deepEqual(layers.map(l=>l.weight),[.2,.4,.4]);
  assert.equal(layers[2].time,.3);
});

test('touring reaches Racing speed range and follows the TS reference',async()=>{
  const rt=await loadNodeRuntime();
  const raw=new rt.wasm.WasmEngine(0,60);
  try {
    const id=raw.spawn_vehicle(0,0,0,0);
    assert.deepEqual(raw.vehicle_params(id),defaultParamArray());
    const params=touringParams();
    raw.set_vehicle_params(id,params);
    const ref=new ReferenceVehicles(1,params);
    raw.set_input(0,1,0);
    let sprint=0;
    for(let i=1;i<=2400;i++){
      raw.step();
      ref.step(0,1,0,1/60);
      if(!sprint && ref.vz[0]*3.6>=100) sprint=i/60;
    }
    raw.vehicle_telemetry(id);
    const v=new Float32Array(rt.memory.buffer,raw.telemetry_ptr(),9)[0];
    assert.ok(Math.abs(v-ref.vz[0])<.001);
    assert.ok(Math.abs(v*3.6-217)<1);
    assert.ok(Math.abs(sprint-3.92)<.2);
  } finally {raw.free();}
});
