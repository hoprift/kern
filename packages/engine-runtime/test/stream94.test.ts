import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {AssetCache,loadFormaWorld,inspectFormaPackage,type FormaWorld} from '../src/forma/loader.ts';
import {pins} from '../src/forma/profile.ts';
import {fsFetch} from './fs-fetch.ts';

const dir=new URL('../../../examples/web-demo/',import.meta.url);
const map=JSON.parse(readFileSync(new URL('forma.config.json',dir),'utf8')).maps.find((m:{id:string})=>m.id==='kern-valley');
const expect=pins(map);
const tile=map.pack+'/terrain/chunks/0_0.bin';
test('Valley: preflight keeps physics intact and verifies deferred terrain before decode',async()=>{
  const requests:string[]=[];
  const fetch=fsFetch(fileURLToPath(dir),{corrupt:['1_0.bin'],missing:['2_0.bin']});
  const cache=new AssetCache(async url=>{requests.push(String(url));return fetch(url);});
  const ctrl=new AbortController();
  const full=await inspectFormaPackage(map.pack,new AssetCache(fsFetch(fileURLToPath(dir))),expect);
  let read!:(url:string)=>Promise<Response>;
  const result=await loadFormaWorld(null,map.pack,{cache,expect,signal:ctrl.signal,streamTerrain:true,
    async loadWorld(_,base,options){
      assert.equal(base,map.pack);
      assert.equal(options.streaming,true);
      read=options.fetch as typeof read;
      return {markers:full.markers,colliders:full.profile!.colliders} as FormaWorld;
    }});
  assert.deepEqual(result.profile!.terrain,full.profile!.terrain);
  assert.ok(!requests.some(url=>url.includes('/chunks/')));
  assert.equal((await read(tile)).ok,true);
  await assert.rejects(read(tile.replace('0_0','1_0')),/HASH_MISMATCH/);
  await assert.rejects(read(tile.replace('0_0','2_0')),/FILE_MISSING/);
  await assert.rejects(read(tile.replace('0_0','8_0')),/CHUNK_MISSING/);
  ctrl.abort();
  await assert.rejects(read(tile),{name:'AbortError'});
});
