import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { buildSandbox, CONTROL_TARGET } from '../src/physics.ts';
import { CHARACTER_ACTION } from '../src/character.ts';
import { readPerception,FAN_POINTS } from '../src/perception.ts';

const runtime=await loadNodeRuntime();
for (const hz of [60,120]) test('perception at '+hz+' Hz: separate memories, cover, debug and reset',()=>{
  const engine=new EngineBridge(runtime,0,hz);
  const raw=engine.raw;
  function observe(debug=false) {
    const rows=readPerception(raw,runtime.memory,debug);
    assert.equal(rows.length,1);
    return rows[0];
  }
  function advance(ticks:number) {
    for(let i=0;i<ticks;i++) raw.step();
    return observe();
  }
  function setup() {
    raw.reset();
    assert.equal(raw.sync_perception(true),0);
    return buildSandbox(raw,'perception');
  }
  try {
    const {observer,distraction}=setup();
    const initial=raw.state_hash();
    const start=observe(true);
    assert.equal(start.id,observer);
    assert.equal(start.attention,'calm');
    assert.equal(start.fan.length,2*FAN_POINTS);
    assert.ok(Math.abs(start.fan[FAN_POINTS]+.65)<.01);
    assert.equal(raw.state_hash(),initial);
    raw.apply_impulse(distraction!,0,0,-30);
    const heard=advance(hz);
    assert.equal(heard.noise,'impact');
    assert.equal(heard.target,0);
    assert.equal(heard.attention,'curious');
    assert.ok(heard.origin[0]<-5);
    assert.equal(advance(hz*2).attention,'calm');
    setup();
    assert.equal(raw.state_hash(),initial);
    raw.set_input(0,1,CONTROL_TARGET.foot|CHARACTER_ACTION.directional);
    assert.equal(advance(hz/2).noise,'step');
    assert.equal(observe().target,0);
    const hashes=[];
    for(let i=0;i<2;i++){
      const {car}=setup();
      raw.set_input(0,1,CONTROL_TARGET.car);
      assert.equal(advance(hz/2).noise,'vehicle');
      const hit=advance(Math.round(.57*hz));
      assert.equal(hit.noise,'break');
      assert.equal(hit.attention,'alert');
      assert.equal(hit.target,car);
      const lost=advance(hz);
      assert.equal(lost.attention,'curious');
      assert.equal(lost.target,car);
      assert.ok(lost.sightSeconds<4 && lost.sightSeconds>0);
      assert.ok(Math.abs(raw.entity_info(car)[2]-lost.lastSeen[2])>2);
      hashes.push(raw.state_hash());
    }
    assert.equal(hashes[0],hashes[1]);
    const {actor}=setup();
    raw.radial_impulse(0,1,0,3.8,170);
    const clear=advance(2*hz);
    assert.equal(clear.target,actor);
    assert.equal(clear.attention,'alert');
    assert.ok(raw.entity_count>20);
  } finally {engine.dispose();}
});
