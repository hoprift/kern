// Per-stage medians are diagnostics. Use compare100.ts for uninstrumented totals.
import {loadNodeRuntime} from './node-runtime.ts';
import {EngineBridge} from '../packages/engine-runtime/src/engine-bridge.ts';
import {buildSandbox} from '../packages/engine-runtime/src/physics.ts';

const runtime=await loadNodeRuntime();
const phases=['integration','broad','narrow','support','prepare','impulses','correction','events','tail'];
for(const mode of ['contacts','moving'] as const){
  const engine=new EngineBridge(runtime,0,60);
  try{
    const raw=engine.raw;
    const setup=()=>{
      raw.reset();
      buildSandbox(raw,'load',{mode,count:5000});
    };
    setup();
    const rows:Float64Array[]=[];
    const dense=mode==='contacts';
    for(let i=dense?-8:-30;i<(dense?32:240);i++){
      if(dense)setup();
      const times=raw.profile_step();
      if(times.length!==phases.length||!times.every(t=>Number.isFinite(t)&&t>=0))throw Error('Invalid phase timings');
      if(i>=0)rows.push(times);
    }
    const stats=phases.map((name,i)=>{
      const values=rows.map(r=>r[i]).sort((a,b)=>a-b);
      return [name,...[.5,.95].map(q=>+values[Math.ceil(q*rows.length)-1].toFixed(4))];
    });
    console.log(JSON.stringify({mode,ticks:rows.length,stats,hash:raw.state_hash()}));
  }finally{engine.dispose();}
}
