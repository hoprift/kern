import assert from 'node:assert/strict';
import test from 'node:test';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {buildSandbox} from '../src/physics.ts';
import {SpatialQueries} from '../src/queries.ts';
import {TERRAIN_COLLIDER_ID} from '../src/collision.ts';
import {spatialCamera,type CameraTrace} from '../src/camera/engine-collide.ts';

const runtime=await loadNodeRuntime();
test('Terrain rim, masks, sorted hits and reset across the WASM bridge',()=>{
  const e=new EngineBridge(runtime,0,60),raw=e.raw;
  try{
    buildSandbox(raw,'terrain');
    raw.add_static_box(4.42,6,-.5,.15,.1,.5,0);
    const hash=raw.state_hash();
    const batch=new SpatialQueries();
    const q={kind:'sphere',origin:[4.42,8,-.5],direction:[0,-2,0],range:8,radius:.78} as const;
    const run=()=>batch.run(raw,runtime.memory,[q,{...q,kind:'ray'},{...q,layers:2},
      {...q,range:0,origin:[4.42,3,-.5]},{...q,origin:[5.5,8,-.5]}]);
    const hits=run();
    assert.deepEqual(hits.map(a=>a.length),[2,1,0,1,0]);
    const rim=hits[0][1];
    assert.equal(rim.id,TERRAIN_COLLIDER_ID);
    assert.ok(Math.abs(rim.distance-(5.4-Math.sqrt(.78**2-.42**2)))<1e-5);
    assert.ok(Math.abs(rim.normal[0]-.42/.78)<1e-5);
    assert.equal(rim.point[0],4);
    assert.equal(hits[3][0].distance,0);
    assert.deepEqual(run(),hits);
    assert.equal(raw.state_hash(),hash);
    raw.reset();
    assert.equal(run().flat().length,0);
  }finally{e.dispose();}
});

test('Camera uses one volume and keeps the full normal clearance on a slope',()=>{
  const e=new EngineBridge(runtime,0,60),raw=e.raw;
  try{
    buildSandbox(raw,'terrain');
    const trace:CameraTrace={pivot:[0,0,0],desired:[0,0,0],radius:0};
    const camera=spatialCamera(raw,runtime.memory,()=>0,trace);
    const free=camera([-6,8,0],[-6,0,0],.78);
    assert.ok(Math.abs(free*8-(8-1.55-.78*Math.hypot(1,.35)-.005))<1e-5);
    assert.equal(trace.hit?.id,TERRAIN_COLLIDER_ID);
    assert.ok(trace.hit!.normal[0]<-.32);
    assert.ok(camera([4.42,8,-.5],[4.42,0,-.5],.78)<.6);
    assert.equal(trace.hit?.point[0],4);
    assert.equal(camera([5.5,8,-.5],[5.5,0,-.5],.78),1);
    assert.equal(trace.hit,undefined);
  }finally{e.dispose();}
});
