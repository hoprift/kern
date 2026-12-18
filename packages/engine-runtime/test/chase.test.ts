import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CameraRig, chase, engineCollide, rigFromPreset, type CameraSubject } from '../src/camera/index.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { settings } from '../src/controls.ts';

function car() {
  return {position:[0,0,0],yaw:0,vehicle:{forward:0,lateral:0,yawRate:0,time:0,load:1}} satisfies CameraSubject;
}

for (const hz of [30,60,120]) {
  test('chase: speed, drift, bends, reverse and comfort at '+hz+' Hz', () => {
    const rig = rigFromPreset('vehicle.chase'), s = car(), m = s.vehicle;
    function run() {
      for (let i=0;i<hz*3;i++) {
        m.time += 1/hz;
        s.position[2] += m.forward/hz;
        rig.update(1/hz,s);
      }
    }
    m.forward = 40;
    run();
    assert.ok(Math.abs(s.position[2]-rig.pose.position[2]-10.2)<.01);
    assert.ok(Math.abs(rig.pose.fov-(60+14*40/45))<.01);
    m.yawRate = .9;
    run();
    assert.ok(rig.pose.look[0] > 1 && Math.abs(rig.pose.position[0])<.01);
    m.yawRate = 0;
    m.lateral = -15;
    run();
    assert.ok(rig.pose.position[0]>1 && rig.pose.look[0]<0);
    m.forward = -10;
    run();
    assert.ok(Math.abs(rig.pose.position[0])<.01 && rig.pose.position[2]<s.position[2]);
    m.forward = 35;
    m.yawRate = .8;
    rig.vehicleIntensity = 0;
    run();
    assert.ok(Math.abs(rig.pose.fov-60)<.01 && Math.abs(rig.pose.look[0])<.01);
    assert.ok(Math.abs(s.position[2]-rig.pose.position[2]-8)<.01);
  });

  test('chase: landing, pause, recovery and replay reset at '+hz+' Hz', () => {
    const rig = new CameraRig(chase()), s = car();
    const frame = (load:number) => {
      s.vehicle.load = load;
      s.vehicle.time += 1/hz;
      return rig.update(1/hz,s).position[1];
    };
    frame(1);
    for(let i=0;i<hz/2;i++) frame(0);
    frame(2);
    for(let i=0;i<Math.round(hz/15);i++) frame(1);
    const dip = rig.pose.position[1];
    assert.ok(dip<3.1 && dip>2.9);
    assert.equal(rig.update(1/hz,s).position[1],dip);
    for(let i=0;i<hz;i++) frame(1);
    assert.ok(Math.abs(rig.pose.position[1]-3.2)<.001);
    for(let i=0;i<hz/2;i++) frame(0);
    rig.resetChase();
    s.position[1] = 15;
    assert.equal(frame(3),18.2);
    s.position[2] = 500;
    s.yaw = Math.PI;
    frame(1);
    assert.ok(Math.abs(rig.pose.position[2]-508)<.001);
  });
}

test('chase collision constrains blended poses and recovers gradually in a corridor', async () => {
  const engine = new EngineBridge(await loadNodeRuntime(),0,60);
  try {
    engine.raw.add_static_box(0,2,-3,5,3,.25,0);
    for(const x of [-1.6,1.6]) engine.raw.add_static_box(x,2,0,.2,3,12,0);
    const rig = rigFromPreset('vehicle.chase'), s = car();
    rig.collide = engineCollide(engine.raw);
    rig.pose.position = [0,4,-12];
    rig.setMode(chase(),.6,s);
    for(let i=0;i<60;i++) {
      const pose = rig.update(1/60,s);
      assert.ok(pose.position[2] >= -2.75 && pose.position[2]<-1);
    }
    engine.raw.clear_statics();
    const z = rig.update(1/60,s).position[2];
    assert.ok(z>-4 && z<-2);
    for(let i=0;i<180;i++) rig.update(1/60,s);
    assert.ok(Math.abs(rig.pose.position[2]+8)<.001);
  } finally { engine.dispose(); }
});

test('vehicle camera intensity migrates, persists and clamps', () => {
  assert.equal(settings({version:1}).chaseIntensity,.75);
  assert.equal(settings({version:1,chaseIntensity:-1}).chaseIntensity,0);
  assert.equal(settings({version:1,chaseIntensity:2}).chaseIntensity,1);
});
