// Usage: node tools/compare100.ts path/to/baseline/pkg > comparison.json
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {arch,cpus,platform,release} from 'node:os';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {EngineBridge,loadRuntime} from '../packages/engine-runtime/src/engine-bridge.ts';
import {buildSandbox} from '../packages/engine-runtime/src/physics.ts';
import {loadNodeRuntime} from './node-runtime.ts';

const dir=process.argv[2];
if(!dir)throw Error('Pass the baseline WASM pkg directory');
const reference=await loadRuntime(await import(pathToFileURL(resolve(dir,'engine_wasm.js')).href),
  new Uint8Array(await readFile(resolve(dir,'engine_wasm_bg.wasm'))));
const current=await loadNodeRuntime();
const cases=[];
for(const mode of ['moving','rest','contacts'] as const){
  const pair=[reference,current].map(rt=>new EngineBridge(rt,0,60));
  const setup=(e:EngineBridge)=>{
    e.raw.reset();
    buildSandbox(e.raw,'load',{mode,count:5000});
  };
  const measure=(e:EngineBridge)=>{
    if(mode==='contacts')setup(e);
    const start=performance.now();
    e.raw.step();
    const step=performance.now();
    e.syncMatrices();
    const end=performance.now();
    return {step:step-start,sync:end-step};
  };
  try{
    const repeats=mode==='contacts'?32:240;
    const warm=mode==='contacts'?8:mode==='rest'?90:30;
    for(const e of pair)setup(e);
    type Sample=ReturnType<typeof measure>;
    const rows:[Sample,Sample][]=[];
    for(let i=-warm;i<repeats;i++){
      const k=i&1;
      const a=measure(pair[k]),b=measure(pair[1-k]);
      if(i>=0)rows.push(k?[b,a]:[a,b]);
    }
    const hashes=pair.map(e=>e.raw.state_hash());
    assert.equal(hashes[0],hashes[1],mode);
    const stats=(key:'step'|'sync')=>[0,1].map(k=>{
      const sorted=rows.map(row=>row[k][key]).sort((a,b)=>a-b);
      return [.5,.95].map(q=>Number(sorted[Math.ceil(repeats*q)-1].toFixed(5)));
    });
    cases.push({mode,warm,repeats,step:stats('step'),sync:stats('sync'),hash:hashes[0]});
  }finally{for(const e of pair)e.dispose();}
}
const report={os:[platform(),release(),arch()],cpu:cpus()[0].model.trim(),node:process.version,cases};
export type Comparison=typeof report;
console.log(JSON.stringify(report,null,2));
