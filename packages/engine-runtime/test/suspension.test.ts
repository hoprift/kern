import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { MATERIALS } from '../src/materials.ts';
import { setupRacing, testTrack, WHEEL_SETUP, type WheelCourse } from '../src/track.ts';
import { encodeMeta, runReplay } from '../src/replay.ts';
import { ReferenceVehicles, ReferenceSuspension } from '../src/vehicle-reference.ts';
import { defaultParamArray } from '../src/vehicle-params.ts';

const runtime = await loadNodeRuntime();

function rig(wheelCourse?: WheelCourse, tickRate = 60) {
  const track = testTrack(wheelCourse);
  const engine = new EngineBridge(runtime, track.halfExtent, tickRate);
  const raw = engine.raw;
  const id = setupRacing(engine, track, undefined, WHEEL_SETUP);
  raw.start_recording(encodeMeta({ format:'engine-replay', version:1, scene:'racing',
    tickRate, setup: WHEEL_SETUP, wheelCourse }), 30);
  function step(x: number, y: number) {
    raw.set_input(x,y,0);
    raw.step();
    assert.ok(raw.vehicle_telemetry(id));
    return new Float32Array(runtime.memory.buffer, raw.wheels_ptr(), 18).slice();
  }
  function verify() {
    const replay = runReplay(runtime, raw.stop_recording());
    assert.equal(replay.ok, true, JSON.stringify(replay.divergence));
    assert.equal(replay.finalHash, raw.state_hash());
  }
  return { engine, raw, id, step, verify };
}

for (const hz of [60,120]) test('split grip matches reference and replay at ' + hz + ' Hz', () => {
  const {engine, raw, id, step, verify} = rig('split', hz);
  try {
    const ref = new ReferenceVehicles(1, defaultParamArray());
    ref.place(0,60,0,0);
    const chassis = new ReferenceSuspension();
    const suspension = { cars: [chassis], ground: (x: number) => ({
      height: 0, ...(x >= 60 ? MATERIALS.asphalt : MATERIALS.grass),
    }) };
    for (let i=0; i<hz; i++) {
      const row = step(0,1);
      ref.step(0,1,0,1/hz,undefined,suspension);
      const pos = raw.entity_info(id);
      assert.ok(Math.hypot(pos[0]-ref.x[0], pos[1]-chassis.y, pos[2]-ref.z[0]) < .001, 'position ' + i);
      for (let j=0; j<12; j++) assert.ok(Math.abs(row[j+6]-chassis.wheels[j]) < .001, 'wheel ' + j + ' tick ' + i);
      if (i===0) assert.deepEqual([row[8],row[11],row[14],row[17]].map(x=>x.toFixed(2)), ['1.00','0.65','1.00','0.65']);
    }
    assert.ok(raw.entity_info(id)[0] < 60);
    verify();
  } finally { engine.dispose(); }
});

test('load moves rearward on throttle, forward under braking, sideways in a bend', () => {
  const {engine, step, verify} = rig();
  try {
    for(let i=0;i<48;i++) step(0,1);
    const accel = step(0,1);
    assert.ok(accel[13] > accel[7] && accel[0] > 0);
    for(let i=0;i<15;i++) step(0,-1);
    const brake = step(0,-1);
    assert.ok(brake[7] > brake[13] && brake[0] < 0);
    for(let i=0;i<30;i++) step(.5,1);
    const bend = step(.5,1);
    assert.ok(bend[7] > bend[10] && bend[1] < 0);
    verify();
  } finally { engine.dispose(); }
});

test('ramp takeoff, free flight, landing and reset', () => {
  const {engine, raw, id, step, verify} = rig('ramp');
  try {
    let flight = false, landed = false, apex = 0;
    for(let i=0;i<240;i++) {
      const w = step(0,1);
      const y = raw.entity_info(id)[1];
      assert.ok(Number.isFinite(y) && y > 0);
      apex = Math.max(y,apex);
      const load = w[7]+w[10]+w[13]+w[16];
      if (load===0 && y>2) flight = true;
      if (flight && load>1 && y<1) landed = true;
    }
    assert.ok(flight && landed && apex>2.9, JSON.stringify({flight,landed,apex}));
    verify();
    raw.reset_vehicle(id,60,.5,0,0);
    assert.equal(step(0,0)[7], .25);
  } finally { engine.dispose(); }
});
