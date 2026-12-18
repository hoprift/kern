import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { buildSandbox, CONTROL_TARGET } from '../src/physics.ts';
import { syncFractures } from '../src/fractures.ts';
import { CHARACTER_ACTION } from '../src/character.ts';

const runtime=await loadNodeRuntime();

test('wall reserves only the central sixteen targets and clears debris on reset',()=>{
  const engine=new EngineBridge(runtime,0,60);
  const raw=engine.raw;
  try {
    const scene=buildSandbox(raw,'wall');
    assert.equal(scene.entities.filter(e=>e.material==='wood').length,16);
    raw.radial_impulse(0,1.8,0,5,220);
    raw.step();
    const hits=syncFractures(raw,runtime.memory,scene,0)!;
    assert.equal(hits.length,16);
    assert.equal(scene.entities.filter(e=>e.fragment).length,128);
    assert.equal(raw.entity_count,353);
    raw.reset();
    buildSandbox(raw,'wall');
    assert.equal(raw.entity_count,241);
    assert.equal(raw.sync_breaks(0),0);
  } finally {engine.dispose();}
});

for(const hz of [60,120]) test('fractures: actor, vehicle, reset and batched results at '+hz+' Hz',()=>{
  const engine=new EngineBridge(runtime,0,hz);
  const raw=engine.raw;
  try {
    for(const mode of ['foot','car','radial','light']) {
      const runs=[];
      for(let run=0;run<2;run++) {
        raw.reset();
        const scene=buildSandbox(raw,'fracture');
        assert.equal(raw.sync_breaks(0),0);
        const first=scene.entities.find(e=>e.material==='glass')!.id;
        if(mode==='radial') raw.radial_impulse(-3.6,0,1,5,120);
        if(mode==='light') raw.apply_loads(new Float32Array([first,5,0,0,-4.94,.65,1]),false);
        if(mode==='foot') raw.set_input(0,1,CONTROL_TARGET.foot|CHARACTER_ACTION.directional);
        if(mode==='car') raw.set_input(0,1,CONTROL_TARGET.car);
        for(let i=0;i<2*hz;i++) raw.step();
        const hits=syncFractures(raw,runtime.memory,scene,0)??[];
        const materials=hits.map(h=>h.material);
        if(mode==='light') {
          assert.equal(hits.length,0);
          assert.ok(raw.entity_info(first)[0]>-4.94);
        }
        if(mode==='foot') assert.ok(materials.includes('glass'));
        if(mode==='car') assert.ok(materials.includes('wood') && materials.includes('concrete'));
        if(mode==='radial') assert.equal(materials.filter(m=>m==='glass').length,6);
        assert.equal(syncFractures(raw,runtime.memory,scene,hits.length),undefined);
        for(const h of hits) assert.equal(raw.entity_info(h.id).length,0);
        assert.equal(new Set(hits.map(h=>h.id)).size,hits.length);
        const parts=scene.entities.filter(e=>e.fragment);
        assert.equal(parts.length,8*hits.length);
        assert.equal(raw.entity_count,17+7*hits.length);
        for(const p of parts) {
          const info=raw.entity_info(p.id);
          assert.equal(info[16],3);
          assert.ok(info.every(Number.isFinite));
          assert.ok(info[1]>0,mode+' '+p.id+' '+info.slice(0,3));
        }
        runs.push({hits,hash:raw.state_hash()});
      }
      assert.deepEqual(runs[0],runs[1]);
    }
  } finally {engine.dispose();}
});
