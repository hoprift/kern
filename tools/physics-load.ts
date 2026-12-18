// Run against a release WASM build. Only step and matrix export are timed.
import { cpus, platform, release, arch } from 'node:os';
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts';
import { buildSandbox, CONTROL_TARGET, LOAD_COUNTS, type LoadSettings } from '../packages/engine-runtime/src/physics.ts';
import { loadNodeRuntime } from './node-runtime.ts';

const runtime=await loadNodeRuntime();
const results=[];
for(const mode of ['contacts','rest','moving','wall'] as const) {
  for(const count of mode==='wall'?[240]:LOAD_COUNTS) {
    const sim:number[]=[],transfer:number[]=[];
    const engine=new EngineBridge(runtime,0,60);
    const raw=engine.raw;
    try {
      const first=mode==='contacts';
      const setup=()=>{
        raw.reset();
        if(mode==='wall') {
          buildSandbox(raw,'wall');
          raw.set_input(0,1,CONTROL_TARGET.car);
        } else buildSandbox(raw,'load',{mode,count} as LoadSettings);
      };
      setup();
      const warmup=mode==='rest'?90:first?2:30;
      for(let i=-warmup;i<(first?9:120);i++) {
        if(first) setup();
        const t=performance.now();
        raw.step();
        const s=performance.now();
        engine.syncMatrices();
        const end=performance.now();
        if(i>=0) {
          sim.push(s-t);
          transfer.push(end-s);
        }
      }
      const stats=(values:number[])=>{
        values.sort((a,b)=>a-b);
        return [.5,.95].map(q=>Number(values[Math.ceil(values.length*q)-1].toFixed(4)));
      };
      results.push({mode,count,step:stats(sim),sync:stats(transfer),sleep:raw.sleeping_count(),
        pairs:raw.pair_candidates,breaks:raw.sync_breaks(0),hash:raw.state_hash()});
    } finally {engine.dispose();}
  }
}
console.log(JSON.stringify({os:[platform(),release(),arch()],cpu:cpus()[0].model,node:process.version,results},null,2));
