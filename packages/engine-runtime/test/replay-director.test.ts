import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { buildReplayScene, encodeMeta, type ReplayMeta } from '../src/replay.ts';
import { directorPose, planReplay, planShot, shotAt, type Sample } from '../src/replay-director.ts';
import { WHEEL_SETUP } from '../src/track.ts';
import { highlightCollector, type Highlight } from '../src/replay-highlights.ts';

test('highlights merge short gaps, separate maneuvers and clamp padding',()=>{
  const {events,sample} = highlightCollector(60,300);
  sample(0,false,false);
  assert.deepEqual(events,[]);
  sample(6,true,true);
  sample(24,true,false);
  sample(60,true,false);
  sample(174,false,true);
  sample(180,false,true);
  sample(294,false,true);
  assert.deepEqual(events,[
    {kind:'jump',first:6,last:24,start:0,end:84},
    {kind:'jump',first:60,last:60,start:0,end:120},
    {kind:'drift',first:174,last:180,start:114,end:240},
    {kind:'drift',first:294,last:294,start:234,end:300},
  ]);
});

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
    const runs:Highlight[][] = [];
    const plan = () => planReplay(runtime,bytes,controller.signal,async()=>{},undefined,
      events=>runs.push(events));
    const shots = await plan();
    assert.deepEqual(shots.map(s=>s.tick),[0,3*tickRate,6*tickRate]);
    assert.equal(shotAt(shots,3*tickRate-1).kind,'jump');
    assert.equal(shotAt(shots,3*tickRate),shots[1]);
    assert.deepEqual(await plan(),shots);
    assert.equal(runs[0][0].kind,'jump');
    assert.deepEqual(runs[0],runs[1]);
    await assert.rejects(planReplay(runtime,bytes,controller.signal,async()=>controller.abort()),{name:'AbortError'});
    assert.equal(raw.state_hash(),hash);
  } finally { engine.dispose(); }
});
