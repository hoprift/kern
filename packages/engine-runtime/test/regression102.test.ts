import {test} from 'node:test';
import assert from 'node:assert/strict';
import {markdown,summarize} from '../../../tools/regression-report.ts';
import type {Comparison} from '../../../tools/compare100.ts';

const limits={median:5,p95:10,floorMs:.01};
// Synthetic inputs exercise the evaluation rules, independent of host timing.
function sample(a:number,b:number):Comparison{
  return {os:['test'],cpu:'test',node:'test',cases:(['moving','rest','contacts'] as const).map(mode=>({
    mode,hash:'same',warm:1,repeats:2,step:[[a,a],[b,b]],sync:[[.001,.002],[.006,.007]],
  }))};
}
test('paired budgets distinguish median, p95 and small absolute changes',()=>{
  const result=summarize([sample(1,1.08),sample(10,10.8),sample(1,.8)],limits);
  assert.equal(result.warnings,3);
  assert.equal(result.rows[0].violations,2);
  assert.equal(result.rows[1].warn,false);
  assert.equal(result.rows[2].warn,false);
  assert.equal(result.rows[0].current.max,10.8);
  assert.match(markdown(result,limits,3),/Warnung\*\* 2\/3/);
});
test('ties, exact limits and a single spike do not cause warnings',()=>{
  assert.equal(summarize([sample(1,1.05),sample(1,9),sample(1,1),sample(1,2)],limits).warnings,0);
});
test('zero reference falls back to absolute change',()=>{
  const result=summarize(Array.from({length:3},()=>sample(0,.1)),limits);
  assert.equal(result.rows[0].deltaPercent,null);
  assert.equal(result.warnings,6);
  assert.doesNotMatch(markdown(result,limits,3),/NaN|Infinity/);
});
test('invalid data, drift and incomplete runs fail hard',()=>{
  const runs=[sample(1,1),sample(1,1),sample(1,1)];
  assert.throws(()=>summarize(runs.slice(1),limits));
  assert.throws(()=>summarize(runs,{...limits,p95:-1}));
  assert.throws(()=>summarize([...runs,sample(1,NaN)],limits));
  runs[1].cases[0].hash='different';
  assert.throws(()=>summarize(runs,limits),/Hash/);
  runs[1].cases.pop();
  assert.throws(()=>summarize(runs,limits),/Lastfall/);
});
