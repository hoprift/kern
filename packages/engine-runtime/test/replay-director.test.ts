import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { buildReplayScene, encodeMeta, type ReplayMeta } from '../src/replay.ts';
import { directorPose, planReplay, planShot, shotAt, type Sample } from '../src/replay-director.ts';
import { WHEEL_SETUP } from '../src/track.ts';

test('director checks visibility through the exit and prioritizes jumps over drift',()=>{
  const car:Sample = {position:[0,0,0],yaw:0,drift:false,air:false,speed:14};
  const exit:Sample = {...car,position:[0,0,3]};
  const track = planShot(0,[car,exit],[[18,4,0],[-20,4,0]],(a,b)=>a[2]===0 || b[0]<0);
  assert.deepEqual(track.station,[-20,4,0]);
  assert.equal(planShot(180,[car],[],()=>false,track).kind,'hood');
  assert.deepEqual(directorPose(track,car,()=>0.5),directorPose({tick:0,kind:'chase'},car,()=>0.5));
  const drift = {...car,drift:true};
  assert.equal(planShot(0,[drift],[],()=>false).kind,'drift');
  assert.equal(planShot(0,[drift,{...exit,air:true}],[],()=>false).kind,'jump');
});

for (const tickRate of [60,120]) test('director plans the same ramp twice at '+tickRate+' Hz',async()=>{
  const runtime = await loadNodeRuntime();
  const meta:ReplayMeta = {format:'engine-replay',version:1,scene:'racing',setup:WHEEL_SETUP,wheelCourse:'ramp',tickRate};
  const {engine} = buildReplayScene(runtime,meta);
  const raw = engine.raw;
  try {
    raw.start_recording(encodeMeta(meta),30);
    for(let i=0;i<10*tickRate;i++) {
      raw.set_input(0,i<2.7*tickRate?1:0,0);
      raw.step();
    }
    const bytes = raw.stop_recording();
    const hash = raw.state_hash();
    const controller = new AbortController();
    const plan = () => planReplay(runtime,bytes,controller.signal,async()=>{});
    const shots = await plan();
    assert.deepEqual(shots.map(s=>s.tick),[0,3*tickRate,6*tickRate]);
    assert.equal(shotAt(shots,3*tickRate-1).kind,'jump');
    assert.equal(shotAt(shots,3*tickRate),shots[1]);
    assert.deepEqual(await plan(),shots);
    await assert.rejects(planReplay(runtime,bytes,controller.signal,async()=>controller.abort()),{name:'AbortError'});
    assert.equal(raw.state_hash(),hash);
  } finally { engine.dispose(); }
});
