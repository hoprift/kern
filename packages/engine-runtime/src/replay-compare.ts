import type { EngineRuntime } from './engine-bridge.ts';
import { buildReplayScene, decodeMeta } from './replay.ts';
import type { TrackLayout } from './track.ts';

const fields = ['position','rotation','scale','linearVelocity','angularVelocity'];
const components = ['activity','vehicle','player','compound','collider','body','character'];
const stride = 17 + components.length * 2;
type Value = number|string|boolean;
export interface Change { component:string; axis?:string; expected:Value; actual:Value }

function rows(words:Uint32Array) {
  if(words.length % stride) throw Error('Ungültige Diagnosedaten');
  const map=new Map<number,Uint32Array>();
  for(let i=0;i<words.length;i+=stride) map.set(words[i],words.subarray(i,i+stride));
  return map;
}

function motion(row:Uint32Array) {
  const values=new Float32Array(row.buffer,row.byteOffset,row.length);
  return (i:number) => Object.is(values[i],-0) ? '-0' : Number.isFinite(values[i]) ? values[i] : String(values[i]);
}

function fingerprint(row:Uint32Array,i:number) {
  return [row[i+1],row[i]].map(n=>n.toString(16).padStart(8,'0')).join('');
}

function changes(a?:Uint32Array,b?:Uint32Array) {
  if(!a || !b) return [{component:'presence',expected:!!a,actual:!!b}] as Change[];
  const result:Change[]=[];
  const left=motion(a), right=motion(b);
  let i=1;
  for(const component of fields) {
    for(const axis of component==='rotation'?'xyzw':'xyz') {
      if(a[i]!==b[i]) result.push({component,axis,expected:left(i),actual:right(i)});
      i++;
    }
  }
  for(const component of components) {
    if(a[i]!==b[i] || a[i+1]!==b[i+1])
      result.push({component,expected:fingerprint(a,i),actual:fingerprint(b,i)});
    i+=2;
  }
  return result;
}

function entities(a:Uint32Array,b:Uint32Array,max:number) {
  const left=rows(a), right=rows(b);
  const items:{id:number;changes:Change[]}[]=[];
  let more=0;
  for(const id of [...new Set([...left.keys(),...right.keys()])].sort((x,y)=>x-y)) {
    const delta=changes(left.get(id),right.get(id));
    if(!delta.length) continue;
    if(items.length<max) items.push({id,changes:delta});
    else more++;
  }
  return {items,more};
}

interface Options {
  track?:(world?:string)=>Promise<TrackLayout|undefined>;
  max?:number;
  yieldControl?:()=>Promise<void>;
}

/** Compare reconstructed states, including tick zero. Stored hashes alone cannot recover old poses. */
export async function compareReplays(rt:EngineRuntime,a:Uint8Array,b:Uint8Array,opts:Options={}) {
  const open=async(bytes:Uint8Array)=>{
    const meta=decodeMeta(rt,bytes);
    const summary=JSON.parse(rt.wasm.replay_summary(bytes)) as {ticks:number;final_hash:string;initial_hash:string};
    const needsWorld=['forma','explore'].includes(meta.scene)||(meta.scene==='game'&&!!meta.world);
    const track=needsWorld ? await opts.track?.(meta.world) : undefined;
    if(needsWorld && !track) throw Error('Passende Forma-Welt fehlt. Bitte zuerst die Welt öffnen.');
    const {engine}=buildReplayScene(rt,meta,track);
    try {
      const error=engine.raw.start_playback(bytes);
      if(error) throw Error(error);
      return {engine,summary};
    } catch(error) { engine.dispose(); throw error; }
  };
  const left=await open(a);
  let right:Awaited<ReturnType<typeof open>>|undefined;
  try {
    right=await open(b);
    const x=left.engine.raw,y=right.engine.raw,sa=left.summary,sb=right.summary;
    const end=Math.min(sa.ticks,sb.ticks);
    let compared=0,expected=x.state_hash(),actual=y.state_hash();
    while(compared<end && expected===actual) {
      x.step(); y.step(); compared++;
      expected=x.state_hash(); actual=y.state_hash();
      if(opts.yieldControl && compared%120===0) await opts.yieldControl();
    }
    const reason=expected!==actual?'state':sa.ticks!==sb.ticks?'length':
      sa.final_hash!==sb.final_hash?'recordedHash':null;
    const firstDivergentTick=reason==='state'?compared:reason==='length'?compared+1:null;
    const max=Number.isFinite(opts.max)?Math.max(0,Math.floor(opts.max!)):20;
    return {
      identical:reason===null,reason,firstDivergentTick,
      ticks:{a:sa.ticks,b:sb.ticks,compared},
      initialHash:{a:sa.initial_hash,b:sb.initial_hash},finalHash:{a:sa.final_hash,b:sb.final_hash},
      checkpointErrors:{a:x.playback_divergence()||null,b:y.playback_divergence()||null},
      divergence: reason==='state' ? {expected,actual,entities:entities(x.replay_snapshot(),y.replay_snapshot(),max)} : null,
    };
  } finally { left.engine.dispose(); right?.engine.dispose(); }
}
