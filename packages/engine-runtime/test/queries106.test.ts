import test from 'node:test';
import assert from 'node:assert/strict';
import {EngineBridge} from '../src/engine-bridge.ts';
import {SpatialQueries,queryRing,type SpatialQuery} from '../src/queries.ts';
import {spawnBody} from '../src/physics.ts';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';

test('indexed queries preserve tie order, high layer bits, triggers and exclusion after slot reuse',async()=>{
  const runtime=await loadNodeRuntime();
  const engine=new EngineBridge(runtime,0,60);
  const raw=engine.raw,batch=new SpatialQueries();
  try{
    const first=spawnBody(raw,'sphere',[0,0,0],1);
    const second=spawnBody(raw,'sphere',[0,0,0],1);
    const trigger=spawnBody(raw,'sphere',[2,0,0],1);
    raw.set_body_filter(trigger,0x80000000,0xffffffff,true);
    const remove=spawnBody(raw,'sphere',[1,0,0],1);
    for(let i=0;i<200;i++)spawnBody(raw,'box',[4*i-400,0,10],1);
    const moving=spawnBody(raw,'sphere',[-8,0,0],1,[12,0,0]);
    const ray={kind:'ray',origin:[-4,0,0],direction:[1,0,0],range:8} as const;
    const requests:SpatialQuery[]=[ray,{...ray,excludeEntity:first},{...ray,triggers:true,layers:0x80000000},
      {...ray,layers:0},{...ray,range:NaN},{...ray,range:300},...queryRing(32)];
    const check=()=>{
      const hash=raw.state_hash();
      const indexed=batch.run(raw,runtime.memory,requests);
      const [grid,scan]=raw.query_stats();
      assert.equal(grid,35);
      assert.equal(scan,1);
      const direct=requests.map(q=>batch.run(raw,runtime.memory,[q])[0]);
      assert.deepEqual(indexed,direct);
      assert.equal(raw.state_hash(),hash);
      return indexed;
    };
    const hits=check();
    assert.deepEqual(hits[0].map(h=>h.id),[first,second,remove]);
    assert.deepEqual(hits[1].map(h=>h.id),[second,remove]);
    assert.deepEqual(hits[2].map(h=>h.id),[trigger]);
    assert.ok(raw.despawn(remove));
    assert.deepEqual(check()[0].map(h=>h.id),[first,second]);
    raw.set_gravity(0,0,0);
    for(let i=0;i<25;i++)raw.step();
    assert.ok(check()[0].some(h=>h.id===moving));
    assert.ok(raw.despawn(moving));
    assert.ok(!check()[0].some(h=>h.id===moving));
    assert.equal(raw.query_batch(new Uint32Array(15)),0);
    assert.deepEqual([...raw.query_stats()],[0,0,0,0]);
  }finally{engine.dispose();}
});
