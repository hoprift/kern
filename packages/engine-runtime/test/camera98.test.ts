import assert from 'node:assert/strict';
import test from 'node:test';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {CameraRig,chase,thirdPerson,spatialCamera,type CameraTrace} from '../src/camera/index.ts';
import {buildSandbox,spawnBody,spawnCarBody} from '../src/physics.ts';

const runtime=await loadNodeRuntime();
const bridge=()=>new EngineBridge(runtime,0,60);

test('Camera volume catches an off-axis post, a ceiling and terrain',()=>{
  const e=bridge(),r=e.raw;
  try{
    const sweep=spatialCamera(r,runtime.memory,()=>0);
    r.add_static_box(.2,1.8,-3,.03,.03,.1,0);
    assert.equal(sweep([0,1.6,0],[0,1.6,-6],0),1);
    const free=sweep([0,1.6,0],[0,1.6,-6],.3);
    assert.ok(free>.44 && free<.48);
    r.clear_statics();
    r.add_static_box(0,3,0,4,.1,4,0);
    assert.ok(Math.abs(sweep([0,1,0],[0,5,0],.3)*4-1.6)<.01);
    r.clear_statics();
    assert.ok(r.set_terrain(2,2,10,-5,-5,[0,0,0,0],[]));
    assert.ok(Math.abs(sweep([0,2,0],[0,-2,0],.3)*4-1.7)<.01);
    assert.equal(sweep([0,2,0],[0,2,0],.3),1);
  }finally{e.dispose();}
});

test('Switching subjects skips only the followed vehicle and ignores triggers',()=>{
  const e=bridge(),r=e.raw;
  try{
    const car=spawnCarBody(r,0,0,0);
    const other=spawnCarBody(r,0,-6,0);
    const trigger=spawnBody(r,'box',[0,.5,-3],1);
    r.set_body_filter(trigger,1,0xffffffff,true);
    let id=car;
    const trace:CameraTrace={pivot:[0,0,0],desired:[0,0,0],radius:0};
    const sweep=spatialCamera(r,runtime.memory,()=>id,trace);
    const hash=r.state_hash();
    assert.ok(Math.abs(sweep([0,.5,0],[0,.5,-10],.3)*10-3.6)<.01);
    assert.equal(trace.hit?.id,other);
    id=other;
    assert.ok(Math.abs(sweep([0,.5,-6],[0,.5,4],.3)*10-3.6)<.01);
    assert.equal(trace.hit?.id,car);
    assert.equal(r.state_hash(),hash);
  }finally{e.dispose();}
});

for(const hz of [60,120])test('Moving barrier clears and the camera recovers at '+hz+' Hz',()=>{
  const e=new EngineBridge(runtime,0,hz),r=e.raw;
  try{
    const {car}=buildSandbox(r,'camera');
    const rig=new CameraRig(chase({distance:9,collisionRadius:.4,recover:3}),
      {collide:spatialCamera(r,runtime.memory,()=>car)});
    const frame=()=>3.5-rig.update(1/hz,{position:[0,.5,3.5],yaw:0}).position[2];
    let last=frame();
    assert.ok(last>3 && last<3.2);
    for(let i=0;i<5*hz;i++){
      r.step();
      const distance=frame();
      assert.ok(distance>=last-1e-4 && distance-last<20/hz);
      last=distance;
    }
    assert.ok(last>8.99);
  }finally{e.dispose();}
});

test('Shoulder camera checks the blended, shaken pose',()=>{
  const e=bridge(),r=e.raw;
  try{
    r.add_static_box(0,2,-2,5,3,.1,0);
    const rig=new CameraRig(thirdPerson(),{collide:spatialCamera(r,runtime.memory,()=>0)});
    const subject={position:[0,0,0] as [number,number,number],yaw:0};
    rig.pose.position=[0,2,-9];
    rig.setMode(thirdPerson({pitch:0,shoulder:.6,collisionRadius:.35}),.6,subject);
    for(let i=0;i<90;i++){
      rig.shake(.3);
      const p=rig.update(1/60,subject);
      assert.ok(p.position[2]>=-1.55 && p.position[2]<-.9);
    }
  }finally{e.dispose();}
});
