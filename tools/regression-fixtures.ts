// Runs the recorded simulation fixtures through the real WASM package.
// The native counterpart is crates/engine-wasm/src/regression.rs (cargo test).
//
//   node tools/regression-fixtures.ts                     check all fixtures
//   node tools/regression-fixtures.ts vehicle-engine      check one
//   node tools/regression-fixtures.ts --update [name …]   rewrite expected values
//
// Expected values are never written without --update. Format: docs/regression.md
import {existsSync,readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import type {EngineRuntime,WasmEngine} from '../packages/engine-runtime/src/engine-bridge.ts';
import {Match,Replica,neutral,pack} from '../packages/engine-runtime/src/network.ts';
import {loadNodeRuntime,ROOT} from './node-runtime.ts';

export const FIXTURES=join(ROOT,'crates/engine-wasm/regression');
/** Snapshot wire format and replica live in TypeScript, so only this run covers them. */
export const NETWORK='network-snapshots';
export interface Checkpoint {label:string;fields:[name:string,value:string][]}

const HINT='Intended change? Rebuild the WASM package, then run `node tools/regression-fixtures.ts --update <name>`.';
const EVENT_STRIDE=8;
const OPERATION=new Set(['shooter_weapon','shooter_sight','race_stage']);
const FUNCTIONS=new Set([...OPERATION,'road_tick','shooter_motion','shot_batch','duel_tick','race_grid','race_items']);

export function fixtureNames(){
  return readdirSync(FIXTURES).filter(f=>f.endsWith('.fixture')).map(f=>f.slice(0,-8)).sort();
}
const text=(value:number)=>Object.is(value,-0)?'-0':String(value);

/** FNV-1a over the bytes, identical to the engine state hash. */
export function fnv(bytes:Uint8Array){
  let hash=0xcbf29ce484222325n;
  for(const byte of bytes)hash=((hash^BigInt(byte))*0x100000001b3n)&0xffffffffffffffffn;
  return hash.toString(16).padStart(16,'0');
}

interface Sim {raw:WasmEngine;events:number[];contacts:number;impulse:number}

/** Executes one script. Every bridge call that reports a rejection aborts the run. */
export function runFixture(rt:EngineRuntime,script:string):Checkpoint[]{
  const sims=new Map<string,Sim>(),packets=new Map<string,Float64Array>(),tables=new Map<string,Float64Array>();
  const ids=new Map<string,number>(),watches:[string,string[]][]=[],result:Checkpoint[]=[];
  const get=<T>(map:Map<string,T>,name:string):T=>{
    const value=map.get(name);
    if(value===undefined)throw Error('Unknown name '+name);
    return value;
  };
  function argument(word:string):number|number[]{
    if(word.startsWith('['))return word.slice(1,-1).split(',').filter(Boolean).map(w=>argument(w) as number);
    if(word.startsWith('$'))return get(ids,word.slice(1));
    const value=Number(word);
    if(!word||!Number.isFinite(value))throw Error('Not a number: '+word);
    return value;
  }
  const numbers=(words:string[])=>words.map(w=>argument(w) as number);
  type Method=(...args:unknown[])=>unknown;
  const method=(raw:object,name:string)=>(raw as Record<string,Method>)[name].bind(raw);

  function step(sim:Sim){
    sim.raw.step();
    const count=sim.raw.sync_events();
    const rows=new Float32Array(rt.memory.buffer,sim.raw.events_ptr(),count*EVENT_STRIDE);
    for(let i=0;i<rows.length;i+=EVENT_STRIDE){
      sim.events[rows[i]]++;
      sim.impulse=Math.max(sim.impulse,rows[i+3]);
    }
    sim.contacts+=sim.raw.contacts;
  }
  function probe([kind,name,...words]:string[]):number{
    if(kind==='packet')return get(packets,name)[Number(words[0])];
    const sim=get(sims,name),raw=sim.raw;
    if(kind==='tally'){
      const at=['begin','end','enter','exit'].indexOf(words[0]);
      return at>=0?sim.events[at]:sim[words[0] as 'contacts'|'impulse'];
    }
    const args=words.map(argument),n=args as number[];
    const accept=(ok:boolean)=>{if(!ok)throw Error('No '+kind+' state');};
    switch(kind){
      case 'entity':return raw.entity_info(n[0])[n[1]];
      case 'character':return raw.character_state(n[0])[n[1]];
      case 'telemetry':
        accept(raw.vehicle_telemetry(n[0]));
        return new Float32Array(rt.memory.buffer,raw.telemetry_ptr(),9)[n[1]];
      case 'combat':{const out=new Float32Array(n[0]);accept(raw.combat_state(out));return out[n[1]];}
      case 'game':{const out=new Uint32Array(9);accept(raw.game_state(out));return out[n[0]];}
      case 'standings':{const out=new Uint32Array(11*n[0]);accept(raw.standings(out));return out[n[1]];}
      case 'patrol':
        accept(raw.sync_patrol()>0);
        return new Float32Array(rt.memory.buffer,raw.patrol_ptr(),raw.patrol_len())[n[0]];
      case 'rewind_gap':return raw.rewind_gap(raw.tick-n[0],n[1],n[2])??NaN;
      case 'rewind_ray':return raw.rewind_ray(raw.tick-n[0],n[1],Float32Array.from(args[2] as number[]),n[3])[n[4]]??-1;
      default:throw Error('Unknown watch '+kind);
    }
  }
  function check(label:string){
    const fields:[string,string][]=watches.map(([field,source])=>{
      const value=probe(source);
      if(!Number.isFinite(value))throw Error(label+' '+field+': '+value);
      return [field,text(value)];
    });
    // Hashes last: a readable field names the cause before the hash does.
    for(const name of [...sims.keys()].sort())fields.push([name+'.hash',get(sims,name).raw.state_hash()]);
    for(const name of [...packets.keys()].sort()){
      const p=get(packets,name);
      fields.push([name+'.hash',fnv(new Uint8Array(p.buffer,p.byteOffset,p.byteLength))]);
    }
    result.push({label,fields});
  }
  function apply(name:string,words:string[]){
    if(!FUNCTIONS.has(name))throw Error('Unknown function '+name);
    const fn=method(rt.wasm,name),packet=OPERATION.has(name)?words[1]:words[0];
    const p=get(packets,packet);
    const ok=OPERATION.has(name)?fn(Number(words[0]),p):
      name==='shooter_motion'?fn(p,get(tables,words[1])):name==='shot_batch'?fn(get(tables,words[1]),p):fn(p);
    if(!ok)throw Error(name+' rejected its packet');
  }
  function line([command,...w]:string[]){
    switch(command){
      case 'native':return;
      case 'engine':
        sims.set(w[0],{raw:new rt.wasm.WasmEngine(Number(w[1]),Number(w[2])),events:[0,0,0,0],contacts:0,impulse:0});
        return;
      case 'call':case 'make':{
        const id=command==='make'?w.shift():undefined;
        const raw=get(sims,w[0]).raw,value=method(raw,w[1])(...w.slice(2).map(argument));
        if(!value)throw Error(w[1]+' rejected: '+raw.last_error);
        if(id)ids.set(id,Number(value));
        return;
      }
      case 'input':get(sims,w[0]).raw.set_input(...numbers(w.slice(1)) as [number,number,number]);return;
      case 'inputs':
        if(!get(sims,w[0]).raw.set_inputs(Float32Array.from(numbers(w.slice(1)))))throw Error('Inputs rejected');
        return;
      case 'step':for(let i=0,sim=get(sims,w[0]);i<Number(w[1]);i++)step(sim);return;
      case 'restore':get(sims,w[0]).raw.restore_prediction(get(sims,w[1]).raw);return;
      case 'packet':packets.set(w[0],Float64Array.from(numbers(w.slice(1))));return;
      case 'table':tables.set(w[0],Float64Array.from(numbers(w.slice(1))));return;
      case 'zeros':packets.set(w[0],new Float64Array(Number(w[1])));return;
      case 'put':get(packets,w[0]).set(numbers(w.slice(2)),Number(w[1]));return;
      case 'copy':{
        const from=Number(w[3]);
        get(packets,w[0]).set(get(packets,w[2]).slice(from,from+Number(w[4])),Number(w[1]));
        return;
      }
      case 'run':for(let i=0;i<Number(w[0]);i++)apply(w[1],w.slice(2));return;
      case 'watch':watches.push([w[0],w.slice(1)]);return;
      case 'check':check(w[0]);return;
      default:throw Error('Unknown command '+command);
    }
  }
  function block(lines:string[][]){
    for(let i=0;i<lines.length;i++){
      if(lines[i][0]!=='repeat'){line(lines[i]);continue;}
      const end=lines.findIndex((l,k)=>k>i&&l[0]==='end');
      if(end<0)throw Error('repeat without end');
      for(let n=0;n<Number(lines[i][1]);n++)block(lines.slice(i+1,end));
      i=end;
    }
  }
  try{
    block(script.split('\n').map(l=>l.split('#')[0].trim().split(/\s+/)).filter(l=>l[0]));
    return result;
  }finally{for(const sim of sims.values())sim.raw.free();}
}

/** Recorded two-seat trial: packet bytes, verified replica and displayed correction. */
export function runNetworkSnapshots(rt:EngineRuntime):Checkpoint[]{
  const result:Checkpoint[]=[];
  for(const scene of ['character','racing'] as const){
    const server=new Match(rt,scene,2),client=new Replica(rt,scene,2,0);
    try{
      const send=()=>{};
      client.receive(server.packet(0),0);
      const forward={x:0,y:1,actions:0},left={x:-1,y:1,actions:0},idle={x:0,y:0,actions:0};
      const seq=new Uint32Array(2);
      for(let update=1;update<=60;update++){
        const now=update*100;
        // The client keeps driving straight on while the server already applies the turn.
        client.sample(forward,now-50,send);
        const own=update<40?forward:update<50?left:idle;
        seq[0]=update;
        for(let i=0;i<6;i++)server.advance(Uint16Array.of(pack(own),update%8<4?pack(forward):neutral),seq);
        const base=client.confirmed.tick,compact=update%2===0,packet=server.packet(base,compact);
        client.receive(packet,now);
        // The countdown lasts 20 updates. Nine keeps both packet formats in the checkpoints.
        if(update<20||update%9!==2)continue;
        const shown=client.sample(own,now+10,send);
        const fields:[string,string][]=[
          ['tick',text(client.confirmed.tick)],['bytes',text(packet.byteLength)],
          ['corrections',text(client.corrections)],['snaps',text(client.snaps)],
        ];
        for(const [at,field] of ['own.x','own.y','own.z'].entries())fields.push([field,text(server.positions[at])]);
        for(const [at,field] of ['other.x','other.y','other.z'].entries())fields.push([field,text(server.positions[7+at])]);
        for(const [at,field] of ['shown.x','shown.y','shown.z'].entries())fields.push([field,text(shown[at])]);
        fields.push(['server.hash',server.game.hash],['client.hash',client.confirmed.hash],['packet.hash',fnv(new Uint8Array(packet))]);
        result.push({label:scene+'-'+update,fields});
      }
    }finally{client.dispose();server.game.dispose();}
  }
  return result;
}

export function format(name:string,checkpoints:Checkpoint[]){
  return '# Generated from the WASM build by `node tools/regression-fixtures.ts --update '+name+'`. Do not edit.\n'+
    checkpoints.map(c=>'\n@ '+c.label+'\n'+c.fields.map(f=>f.join(' ')+'\n').join('')).join('');
}
export function parseExpected(source:string):Checkpoint[]{
  const out:Checkpoint[]=[];
  for(const line of source.split('\n')){
    if(!line||line.startsWith('#'))continue;
    if(line.startsWith('@ '))out.push({label:line.slice(2),fields:[]});
    else{
      const at=line.indexOf(' ');
      out.at(-1)!.fields.push([line.slice(0,at),line.slice(at+1)]);
    }
  }
  return out;
}

/** Describes the first diverging checkpoint and field, or returns undefined. Bit equality. */
export function firstDivergence(name:string,expected:Checkpoint[],actual:Checkpoint[]):string|undefined{
  const shape=(list:Checkpoint[])=>JSON.stringify(list.map(c=>[c.label,c.fields.map(f=>f[0])]));
  if(shape(expected)!==shape(actual))return name+': checkpoints or fields differ from the expected file. '+HINT;
  for(const [i,{label,fields}] of expected.entries()){
    const wrong=fields.flatMap(([field,want],k)=>{
      const got=actual[i].fields[k][1];
      if(got===want)return [];
      const delta=field.endsWith('.hash')?'':', difference '+(Number(got)-Number(want)).toExponential();
      return [field+': expected '+want+', got '+got+delta];
    });
    if(wrong.length)return name+': first divergence at checkpoint '+(i+1)+'/'+expected.length+' "'+label+'", field '+
      wrong.join('\n    also ')+'\n  '+HINT;
  }
}

export function runNamed(rt:EngineRuntime,name:string){
  return name===NETWORK?runNetworkSnapshots(rt):runFixture(rt,readFileSync(join(FIXTURES,name+'.fixture'),'utf8'));
}
export function checkFixture(rt:EngineRuntime,name:string){
  const file=join(FIXTURES,name+'.expected');
  if(!existsSync(file))return name+'.expected is missing. '+HINT;
  return firstDivergence(name,parseExpected(readFileSync(file,'utf8').replaceAll('\r','')),runNamed(rt,name));
}

/** A reference written from an outdated package would silently freeze old behaviour. */
function assertFreshPackage(){
  const newest=(dir:string):number=>Math.max(...readdirSync(dir,{withFileTypes:true}).map(entry=>
    entry.isDirectory()?newest(join(dir,entry.name)):
      entry.name.endsWith('.rs')&&entry.name!=='regression.rs'&&entry.name!=='tests.rs'?statSync(join(dir,entry.name)).mtimeMs:0));
  const source=Math.max(newest(join(ROOT,'crates/engine-core/src')),newest(join(ROOT,'crates/engine-wasm/src')));
  if(statSync(join(ROOT,'crates/engine-wasm/pkg/engine_wasm_bg.wasm')).mtimeMs<source)
    throw Error('WASM package is older than the Rust sources. Run `npm run build:wasm` in examples/web-demo first.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {values,positionals}=parseArgs({allowPositionals:true,options:{update:{type:'boolean',default:false}}});
  const known=[...fixtureNames(),NETWORK];
  for(const name of positionals)if(!known.includes(name))throw Error('Unknown fixture '+name+'. Known: '+known.join(', '));
  if(values.update)assertFreshPackage();
  const rt=await loadNodeRuntime();
  for(const name of positionals.length?positionals:known){
    const difference=checkFixture(rt,name);
    if(!difference)console.log(name+': identical');
    else if(values.update){
      writeFileSync(join(FIXTURES,name+'.expected'),format(name,runNamed(rt,name)));
      console.log('updated '+difference.replace(HINT,'').trimEnd());
    }else{
      console.error(difference);
      process.exitCode=1;
    }
  }
}
