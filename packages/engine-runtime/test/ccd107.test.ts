import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EngineBridge} from '../src/engine-bridge.ts';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {spawnBody} from '../src/physics.ts';
import {fitCar,VEHICLE_SPAN} from '../src/collision.ts';

const runtime=await loadNodeRuntime();
for(const hz of [30,60,120]) {
  test('angular sweep catches an intermediate corner at '+hz+' Hz',()=>{
    const e=new EngineBridge(runtime,0,hz),r=e.raw;
    try{
      const run=(wall:boolean)=>{
        r.reset();
        r.set_gravity(0,0,0);
        if(wall)r.add_static_box(1.25,1,-1.25,.04,1,.04,0);
        const id=spawnBody(r,'box',[0,1,0],1);
        r.set_collider_obb(id,new Float32Array([2,.15,.1,0,0,0,1]));
        r.set_angular_velocity(id,0,Math.PI*hz/2,0);
        r.step();
        const data=r.entity_info(id);
        const angle=2*Math.atan2(data[4],data[6]);
        const hash=r.state_hash();
        assert.equal(e.syncMatrices().data[0],1);
        assert.ok(Math.abs(e.syncMatrices(true).data[0]-Math.cos(angle))<1e-5);
        assert.equal(r.state_hash(),hash);
        if(wall){
          assert.ok(angle>.55&&angle<Math.PI/4,'angle '+angle);
          assert.equal(data[14],0);
        }else assert.ok(Math.abs(angle-Math.PI/2)<.0001);
        return r.state_hash();
      };
      assert.equal(run(true),run(true));
      run(false);
    }finally{e.dispose();}
  });

  test('vehicle extremities stop at a narrow post and clear low steps at '+hz+' Hz',()=>{
    const e=new EngineBridge(runtime,0,hz),r=e.raw;
    try{
      for(const side of [false,true])for(const sign of [-1,1])for(const low of [false,true]){
        r.reset();
        r.set_gravity(0,0,0);
        const id=spawnBody(r,'box',[0,.5,0],1,[0,0,0],{restitution:0});
        r.set_collider_sphere(id,1.2,0,true);
        const span=VEHICLE_SPAN;
        r.set_collider_span(id,span.base,span.step,span.height);
        fitCar(r,id,0);
        const distance=side?5:6;
        r.add_static_box(side?sign*distance:.86,low?.1:.5,side?2.06:sign*distance,.05,low?.1:1,.05,0);
        const speed=hz*128;
        r.set_velocity(id,side?sign*speed:0,0,side?0:sign*speed);
        r.step();
        const data=r.entity_info(id);
        const actual=data[side?0:2]*sign;
        const expected=low?128:distance-.05-(side?.9:2.1);
        assert.ok(Math.abs(actual-expected)<.002,JSON.stringify({side,sign,low,actual,expected}));
      }
    }finally{e.dispose();}
  });

  test('fast initial penetration resolves on the entry side at '+hz+' Hz',()=>{
    const e=new EngineBridge(runtime,0,hz),r=e.raw;
    try{
      r.set_gravity(0,0,0);
      r.add_static_box(0,0,.21,.01,2,.2,0);
      const id=spawnBody(r,'box',[-.08,0,0],.4,[hz*32,0,0],{restitution:0});
      r.step();
      const p=r.entity_info(id);
      assert.ok(p[0]<=-.209&&p[10]<=0,'position '+p[0]);
    }finally{e.dispose();}
  });
}
