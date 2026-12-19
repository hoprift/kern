// Usage: node tools/parity101.ts path/to/baseline/pkg > parity.json
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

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
const results=[];
for(const [scene,mode,ticks] of [
  ['load','contacts',4],['load','moving',60],['load','rest',120],['wall','moving',120],
  ['joints','moving',120],['stacks','moving',120],
] as const){
  const pair=[reference,current].map(rt=>new EngineBridge(rt,0,60));
  try{
    const [a,b]=pair.map(e=>e.raw);
    for(const raw of [a,b]){
      buildSandbox(raw,scene,{mode,count:5000});
      raw.trace_contacts(true);
    }
    a.start_recording(new TextEncoder().encode('{}'),1);
    let events=0,contacts=0;
    for(let i=0;i<ticks;i++){
      if(scene==='wall')for(const raw of [a,b])raw.set_input(0,1,0);
      a.step();
      if(i%2)b.step();
      else {
        const times=b.profile_step();
        assert.equal(times.length,9);
        assert.ok(times.every(t=>Number.isFinite(t)&&t>=0));
      }
      const label=scene+' '+mode+' tick '+(i+1);
      assert.equal(a.state_hash(),b.state_hash(),label);
      for(const kind of ['events','contacts'] as const){
        const buffers=[a,b].map((r,k)=>{
          const n=kind==='events'?r.sync_events():r.sync_contacts();
          const ptr=kind==='events'?r.events_ptr():r.contacts_ptr();
          return Buffer.from((k?current:reference).memory.buffer,ptr,n*(kind==='events'?8:9)*4);
        });
        assert.ok(buffers[0].equals(buffers[1]),label+' '+kind);
        if(kind==='events')events+=buffers[0].length/32;
        else contacts+=buffers[0].length/36;
      }
    }
    const replay=a.stop_recording();
    b.reset();
    buildSandbox(b,scene,{mode,count:5000});
    assert.equal(b.start_playback(replay),'');
    b.run_playback_to_end();
    assert.equal(b.playback_divergence(),'');
    assert.equal(a.state_hash(),b.state_hash());
    results.push({scene,mode,ticks,events,contacts,hash:b.state_hash()});
  }finally{for(const e of pair)e.dispose();}
}
export type Parity=typeof results;
console.log(JSON.stringify(results));
