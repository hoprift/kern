// Usage: node tools/queries106.ts path/to/baseline/pkg > comparison.json
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {arch,cpus,platform,release} from 'node:os';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {EngineBridge,loadRuntime} from '../packages/engine-runtime/src/engine-bridge.ts';
import {buildSandbox} from '../packages/engine-runtime/src/physics.ts';
import {loadNodeRuntime} from './node-runtime.ts';

import {SpatialQueries,queryRing} from '../packages/engine-runtime/src/queries.ts';
import {summarize} from '../packages/engine-runtime/src/stats.ts';

const dir=process.argv[2];
if(!dir)throw Error('Pass the baseline WASM pkg directory');
const reference=await loadRuntime(await import(pathToFileURL(resolve(dir,'engine_wasm.js')).href),
  new Uint8Array(await readFile(resolve(dir,'engine_wasm_bg.wasm'))));
const current=await loadNodeRuntime();
const cases=[];
for(const count of [100,1000,5000] as const){
  const pair=[reference,current].map(rt=>new EngineBridge(rt,0,60));
  try{
    for(const e of pair)buildSandbox(e.raw,'load',{mode:'moving',count});
    const workloads=[1,8,128].map(n=>({
      n,input:new SpatialQueries().pack(queryRing(n)),before:[] as number[],after:[] as number[],
      hits:0,candidates:0,casts:0,indexed:0,scanned:0,
    }));
    for(let i=-12;i<60;i++){
      for(const e of pair)e.raw.step();
      for(const w of workloads){
        const measure=(k:number)=>{
          const r=pair[k].raw;
          const start=performance.now();
          const n=r.query_batch(w.input);
          const elapsed=performance.now()-start;
          if(i>=0)(k?w.after:w.before).push(elapsed);
          const buffer=(k?current:reference).memory.buffer;
          return Buffer.from(buffer,r.query_ptr(),n*44);
        };
        const a=measure(i&1),b=measure(1-(i&1));
        assert.ok(a.equals(b),'Hit mismatch at '+[count,w.n,i].join('/'));
        if(i>=0){
          const [indexed,scanned,candidates,casts]=pair[1].raw.query_stats();
          w.indexed+=indexed;w.scanned+=scanned;
          w.candidates+=candidates;w.casts+=casts;w.hits+=a.length/44;
        }
      }
      assert.equal(pair[0].raw.state_hash(),pair[1].raw.state_hash());
    }
    for(const {n,before,after,hits,candidates,casts,indexed,scanned} of workloads){
      cases.push({count,requests:n,before:summarize(before),after:summarize(after),hits,candidates,casts,indexed,scanned});
    }
  }finally{for(const e of pair)e.dispose();}
}
console.log(JSON.stringify({os:[platform(),release(),arch()],cpu:cpus()[0].model.trim(),node:process.version,cases},null,2));
