import test from 'node:test';
import assert from 'node:assert/strict';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {buildSandbox} from '../src/physics.ts';
import {SpatialQueries,type SpatialQuery} from '../src/queries.ts';
import {addStatics} from '../src/collision.ts';

const runtime=await loadNodeRuntime();
const ray={kind:'ray',origin:[-5.6,.75,0],direction:[3,0,0],range:13} as const;

test('Queries share a batch, preserve ordering and do not mutate the simulation',()=>{
  const r=new EngineBridge(runtime,0,60).raw;
  const {entities}=buildSandbox(r,'queries');
  const batch=new SpatialQueries();
  const before=r.state_hash();
  const requests:SpatialQuery[]=[
    ray,{...ray,triggers:true},{...ray,kind:'sphere',radius:.65,triggers:true},
    {...ray,kind:'box',half:[.65,.65,.65],triggers:true},
    {...ray,layers:2,excludeEntity:entities[4].id},
    {kind:'box',origin:[-.65,.75,0],half:[.65,.65,.65]},
    {...ray,range:1.24},{...ray,range:NaN},{...ray,direction:[0,0,0]},
    {...ray,kind:'sphere',radius:-1},
  ];
  const hits=batch.run(r,runtime.memory,requests);
  assert.deepEqual(hits.map(a=>a.length),[2,3,4,4,0,1,0,0,0,0]);
  assert.deepEqual(hits[2].map(h=>h.id),entities.slice(4,8).map(e=>e.id));
  assert.equal(hits[1][1].trigger,true);
  assert.equal(hits[5][0].distance,0);
  assert.ok(Math.abs(hits[3][0].distance-.6)<1e-5);
  assert.ok(Math.abs(hits[0][0].point[0]+4.35)<1e-5);
  assert.equal(hits[0][0].normal[0],-1);
  assert.deepEqual(batch.run(r,runtime.memory,[]),[]);
  assert.deepEqual(batch.run(r,runtime.memory,requests),hits);
  assert.equal(r.state_hash(),before);
});

test('Static and entity IDs remain distinct and all 32 layer bits survive',()=>{
  const r=new EngineBridge(runtime,0,120).raw;
  const {entities}=buildSandbox(r,'queries');
  const id=entities[4].id;
  r.set_body_filter(id,0x80000000,0xffffffff,false);
  addStatics(r,[{kind:'box',center:[-3.6,.75,0],half:[.75,.75,.75]}]);
  const batch=new SpatialQueries();
  const [all,high,none]=batch.run(r,runtime.memory,[ray,{...ray,layers:0x80000000},{...ray,layers:0}]);
  assert.equal(all.length,3);
  assert.equal(all[0].entity,false);
  assert.equal(all[1].entity,true);
  assert.equal(all[0].distance,all[1].distance);
  assert.deepEqual(high.map(h=>h.id),[id]);
  assert.deepEqual(none,[]);
  assert.equal(r.query_batch(new Uint32Array(13)),0);
});
