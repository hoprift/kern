import {test} from 'node:test';
import assert from 'node:assert/strict';
import {memoryTrend} from '../../../tools/memory-trend.ts';

function samples(){
  return (['switch','reset'] as const).flatMap(kind=>Array.from({length:7},(_,i)=>({
    kind,i,heap:5000,wasm:65536,geometries:kind==='reset'?20:10,
    textures:2,programs:5,materials:3,nodes:100,listeners:12,
  })));
}
test('memory checkpoints separate scenes and preserve transient peaks',()=>{
  const data=samples();
  data[6].geometries=100;
  const rows=memoryTrend(data);
  assert.equal(rows.some(r=>r.warn),false);
  assert.equal(rows.find(r=>r.key==='geometries'&&r.kind==='switch')?.peak,100);
});
test('retained geometry and heap growth trigger separate warnings',()=>{
  const data=samples();
  for(const s of data){
    if(s.kind==='reset')s.geometries+=s.i*7;
    else if(s.i>3)s.heap+=1048577;
  }
  assert.deepEqual(memoryTrend(data).filter(r=>r.warn).map(r=>[r.kind,r.key,r.delta]),
    [['switch','heap',1048577],['reset','geometries',28]]);
});
test('memory reports reject missing or malformed samples',()=>{
  assert.throws(()=>memoryTrend(samples().slice(1)),/checkpoint/);
  const data=samples();
  data[3].wasm=NaN;
  assert.throws(()=>memoryTrend(data),/wasm/);
});
