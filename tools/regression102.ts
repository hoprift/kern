// Usage: node tools/regression102.ts .engine/ref101 [--runs 5] [--strict]
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import type {Comparison} from './compare100.ts';
import type {Parity} from './parity101.ts';
import {markdown,summarize} from './regression-report.ts';

const {values,positionals}=parseArgs({allowPositionals:true,options:{
  runs:{type:'string',default:'3'},median:{type:'string',default:'5'},p95:{type:'string',default:'10'},
  'floor-ms':{type:'string',default:'0.01'},strict:{type:'boolean',default:false},
  out:{type:'string',default:'.engine/regression102'},
}});
assert.equal(positionals.length,1,'Referenzverzeichnis mit engine_wasm.js und engine_wasm_bg.wasm angeben');
const reference=realpathSync(positionals[0]);
const current=realpathSync(resolve(import.meta.dirname,'../crates/engine-wasm/pkg'));
assert.notEqual(reference,current,'Separate Referenz erforderlich');
const count=Number(values.runs);
assert.ok(Number.isInteger(count)&&count>=3&&count<=31,'3 bis 31 Läufe angeben');
function budget(value:string){
  assert.ok(value.trim()&&Number.isFinite(+value)&&+value>=0,'Ungültiges Budget');
  return +value;
}
const limits={median:budget(values.median),p95:budget(values.p95),floorMs:budget(values['floor-ms'])};
function fingerprint(dir:string){
  return ['engine_wasm.js','engine_wasm_bg.wasm'].map(file=>
    createHash('sha256').update(readFileSync(join(dir,file))).digest('hex'));
}
const identity=()=>({reference:fingerprint(reference),current:fingerprint(current)});
const packages=identity();
function run<T>(script:string):T{
  // Fresh process for independent warm-up and WASM memory on every run.
  const data=execFileSync(process.execPath,[join(import.meta.dirname,script),reference],
    {encoding:'utf8',stdio:['ignore','pipe','inherit']});
  assert.deepEqual(identity(),packages,'Paket während der Messung verändert');
  return JSON.parse(data);
}
const parity=run<Parity>('parity101.ts');
const runs:Comparison[]=[];
for(let i=0;i<count;i++){
  console.error('Vergleich '+(i+1)+'/'+count);
  runs.push(run<Comparison>('compare100.ts'));
}
const summary=summarize(runs,limits);
const report=markdown(summary,limits,count)+'\n## Determinismus\n\n'+
  parity.map(p=>'- '+(p.scene==='load'?p.mode:p.scene)+' · '+p.ticks+' Ticks · '+p.contacts+
    ' Kontaktproben · '+p.events+' Ereignisse · Replay OK · '+p.hash).join('\n')+'\n';
mkdirSync(values.out,{recursive:true});
writeFileSync(join(values.out,'report.json'),JSON.stringify({version:1,packages,limits,summary,parity,runs},null,2)+'\n');
writeFileSync(join(values.out,'report.md'),report);
console.log(report);
if(values.strict&&summary.warnings)process.exitCode=2;
