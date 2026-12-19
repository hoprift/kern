import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {compareReplays} from '../src/replay-compare.ts';
import {buildReplayScene,encodeMeta,recordDriveScript,type ReplayMeta} from '../src/replay.ts';
import {touringParams} from '../src/vehicle-params.ts';

const rt=await loadNodeRuntime();
const straight=recordDriveScript(rt,'accelerate');
const turn=recordDriveScript(rt,'turn_right');
function record(ticks:number,params?:number[]) {
  const meta:ReplayMeta={format:'engine-replay',version:1,scene:'drive',tickRate:60,vehicleParams:params};
  const {engine}=buildReplayScene(rt,meta);
  try {
    engine.raw.start_recording(encodeMeta(meta),30);
    for(let i=0;i<ticks;i++) engine.raw.step();
    return engine.raw.stop_recording();
  } finally {engine.dispose()}
}

test('first motion change is between checkpoints and reverses with source order',async()=>{
  const r=await compareReplays(rt,straight,turn);
  assert.equal(r.firstDivergentTick,61);
  assert.equal(r.ticks.compared,61);
  const [entity]=r.divergence!.entities.items;
  assert.equal(entity.id,1);
  assert.deepEqual([...new Set(entity.changes.map(c=>c.component))],['position','rotation','linearVelocity','vehicle']);
  const rev=await compareReplays(rt,turn,straight);
  assert.deepEqual(rev.divergence!.entities.items[0].changes,entity.changes.map(c=>({...c,actual:c.expected,expected:c.actual})));
  assert.deepEqual((await compareReplays(rt,straight,turn,{max:0})).divergence!.entities,{items:[],more:1});
});
test('tick zero detects a vehicle configuration change without movement',async()=>{
  const params=Array.from(touringParams());
  const a=record(2,params);
  params[0]*=1.01;
  const r=await compareReplays(rt,a,record(2,params));
  assert.equal(r.firstDivergentTick,0);
  assert.deepEqual(r.divergence!.entities.items[0].changes.map(c=>c.component),['vehicle']);
});
test('a shorter recording has a first missing tick but no invented entity delta',async()=>{
  const r=await compareReplays(rt,record(7),record(9));
  assert.equal(r.firstDivergentTick,8);
  assert.equal(r.reason,'length');
  assert.equal(r.divergence,null);
});
test('invalid input and cancellation leave subsequent comparisons intact',async()=>{
  await assert.rejects(compareReplays(rt,straight,new Uint8Array(4)));
  await assert.rejects(compareReplays(rt,straight,straight,{yieldControl:async()=>{throw Error('cancel')}}),/cancel/);
  const r=await compareReplays(rt,straight,straight);
  assert.equal(r.identical,true);
  assert.equal(r.firstDivergentTick,null);
  assert.equal(r.ticks.compared,r.ticks.a);
});
