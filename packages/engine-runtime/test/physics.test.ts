// M10: sandbox scenarios through the real WASM build – determinism, events,
// anti-tunneling and bounds, the same worlds the playground shows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { buildSandbox, CONTROL_TARGET, readEvents, SANDBOX_SCENARIOS, spawnBody, spawnCarBody, type SandboxScenario } from '../src/physics.ts';
import { CHARACTER_ACTION, characterArray } from '../src/character.ts';
import { buildReplayScene, encodeMeta, runReplay, type ReplayMeta } from '../src/replay.ts';
import { RACING_SETUP } from '../src/track.ts';

const runtime = await loadNodeRuntime();

test('load test preserves contact events and resumes from full sleep',()=>{
  const engine=new EngineBridge(runtime,0,60);
  const raw=engine.raw;
  try {
    buildSandbox(raw,'load',{count:5000,mode:'contacts'});
    raw.step();
    const events=readEvents(raw,runtime.memory);
    assert.equal(events.length,19577);
    assert.ok(events.every(e=>e.kind==='begin' && Number.isFinite(e.impulse)));
    raw.reset();
    const {entities}=buildSandbox(raw,'load',{count:500,mode:'rest'});
    for(let i=0;i<60;i++) raw.step();
    assert.equal(raw.sleeping_count(),500);
    assert.equal(raw.sync_events(),0);
    assert.equal(raw.pair_candidates,0);
    const id=entities[0].id;
    const [x,y,z]=raw.entity_info(id);
    raw.apply_loads(new Float32Array([id,0,4,0,x,y,z]),false);
    raw.step();
    assert.equal(raw.sleeping_count(),499);
    assert.ok(raw.entity_info(id)[1]>y);
  } finally {engine.dispose();}
});

test('racing replays preserve both legacy and bodywork contacts', () => {
  for (const carBox of [undefined, true] as const) {
    const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene: 'racing', setup: RACING_SETUP, tickRate: 60, carBox };
    const { engine, vehicleId } = buildReplayScene(runtime, meta);
    try {
      assert.equal(engine.raw.entity_info(vehicleId)[16], carBox ? 3 : 1);
      engine.raw.start_recording(encodeMeta(meta), 30);
      for (let i = 0; i < 60; i++) engine.raw.step();
      const replay = runReplay(runtime, engine.raw.stop_recording());
      assert.ok(replay.ok, replay.error);
      assert.equal(replay.ticks, 60);
    } finally { engine.dispose(); }
  }
});

test('front, rear and side contacts follow the rotated bodywork',()=>{
  for (const yaw of [0, Math.PI/2]) for (const sign of [-1,1]) {
    const engine=new EngineBridge(runtime,0,60);
    const raw=engine.raw;
    try {
      const car=spawnCarBody(raw,0,0,yaw);
      const x=Math.sin(yaw),z=Math.cos(yaw);
      raw.add_static_box(sign*x*2.5,1,sign*z*2.5,4,1,.5,yaw);
      raw.add_static_cylinder(z*1.3,1,-x*1.3,.5,1,0,0,0,1);
      raw.step();
      const p=raw.entity_info(car);
      assert.equal(p[16],3);
      assert.ok(Math.abs((p[0]*x+p[2]*z)*sign+.1)<.002);
      assert.ok(Math.abs(p[0]*z-p[2]*x+.1)<.002);
    } finally {engine.dispose();}
  }
});

for (const hz of [60,120]) test('impulse course: off-centre hit spins then stops on the floor at '+hz+' Hz',()=>{
  const engine=new EngineBridge(runtime,0,hz);
  const raw=engine.raw;
  try {
    const {entities,car}=buildSandbox(raw,'interaction');
    assert.equal(raw.entity_info(car)[16],3);
    const id=entities.filter(e=>e.mass===6).at(-1)!.id;
    const [x,y,z]=raw.entity_info(id);
    raw.apply_loads([id,0,12,-34,x+.48,y+.32,z+.6],false);
    assert.ok(Math.abs(raw.entity_info(id)[14])>1);
    for(let i=0;i<10*hz;i++) raw.step();
    const rest=raw.entity_info(id);
    assert.ok(rest.slice(13,16).every(v=>v===0));
    for(let i=0;i<hz;i++) raw.step();
    assert.deepEqual(raw.entity_info(id),rest);
  } finally {engine.dispose();}
});

for (const hz of [60,120]) test('yard: exclusive input, mass and off-centre impulses at '+hz+' Hz',()=>{
  function impact(car:boolean, offset:number, mass=6, run=false) {
    const engine=new EngineBridge(runtime,0,hz);
    const raw=engine.raw;
    try {
      raw.set_motion_options(false,true);
      raw.add_static_box(0,-.5,0,20,.5,20,0);
      const actor=raw.spawn_character(car?8:0,0,6,Math.PI,characterArray());
      const vehicle=spawnCarBody(raw,car?0:8,8,Math.PI);
      const id=spawnBody(raw,'box',[offset,.65,0],1.3,[0,0,0],{mass,friction:.46,restitution:.08});
      raw.set_collider_obb(id,[.65,.65,.65,0,0,0,1]);
      raw.set_input(0,1,car?CONTROL_TARGET.car:CONTROL_TARGET.foot|CHARACTER_ACTION.directional|(run?CHARACTER_ACTION.run:0));
      for(let tick=0;tick<2*hz;tick++) {
        raw.step();
        const info=raw.entity_info(id);
        if (info[12]<-.1) {
          assert.equal(raw.entity_info(car?actor:vehicle)[2],car?6:8);
          if (car) assert.ok(raw.entity_info(vehicle)[2]>2.5);
          return {speed:-info[12],spin:info[14]};
        }
      }
      throw Error('Missing contact');
    } finally {engine.dispose();}
  }
  for (const car of [false,true]) {
    const centre=impact(car,0);
    assert.ok(Math.abs(centre.spin)<.001);
    assert.ok(centre.speed>impact(car,0,240).speed);
    const offset=car ? .5 : .25;
    assert.ok(impact(car,offset).spin<-.1);
    assert.ok(impact(car,-offset).spin>.1);
  }
  assert.ok(impact(false,0,6,true).speed>impact(false,0).speed);
});

for (const hz of [60,120]) test('stacks: settling, friction and selective wake at '+hz+' Hz',()=>{
  const engine=new EngineBridge(runtime,0,hz);
  const raw=engine.raw;
  try {
    const {entities}=buildSandbox(raw,'stacks');
    const states=()=>entities.map(e=>raw.entity_info(e.id));
    for(let i=0;i<5*hz;i++) raw.step();
    assert.equal(raw.sleeping_count(),14);
    const rest=states();
    for(const [i,s] of rest.slice(0,12).entries()) {
      assert.ok(Math.abs(s[1]-(.6+i%4*1.2))<.012);
      assert.equal(s[0],(Math.floor(i/4)-1)*4);
      assert.equal(s[2],-2);
      assert.ok(s.slice(10,16).every(n=>n===0));
    }
    // Both crates start at -5 m with 4 m/s. Stopping distance = v²/(2 μ g).
    for (const [i,mu] of [.15,.8].entries())
      assert.ok(Math.abs(rest[12+i][0]+5-8/(mu*9.81))<.04);
    for(let i=0;i<5*hz;i++) raw.step();
    assert.deepEqual(states(),rest);
    raw.apply_impulse(entities[3].id,4,0,0);
    raw.step();
    assert.equal(raw.sleeping_count(),10);
    assert.deepEqual(states().slice(4),rest.slice(4));
    raw.despawn(entities[8].id);
    for(let i=0;i<hz/4;i++) raw.step();
    assert.ok(raw.entity_info(entities[9].id)[1]<rest[9][1]-.1);
  } finally {engine.dispose();}
});

test('a moving ball wakes only the stack it hits',()=>{
  const engine=new EngineBridge(runtime,0,60);
  const raw=engine.raw;
  try {
    const {entities}=buildSandbox(raw,'stacks');
    spawnBody(raw,'sphere',[-4,9,-2],1,[0,-1,0],{gravityScale:0,mass:6,damping:0});
    for(let i=0;i<205;i++) raw.step();
    assert.equal(raw.sleeping_count(),14);
    for(let i=0;i<60 && raw.sleeping_count()===14;i++) raw.step();
    assert.equal(raw.sleeping_count(),10);
    assert.ok(raw.entity_info(entities[3].id)[11]<0);
  } finally {engine.dispose();}
});

for (const hz of [60,120]) test('interaction: ramp, mass, torque and radial impulse at '+hz+' Hz',()=>{
  const hashes=[];
  for(let pass=0;pass<2;pass++) {
    const engine=new EngineBridge(runtime,0,hz);
    try {
      const raw=engine.raw;
      const {entities}=buildSandbox(raw,'interaction');
      const [ball,,light,medium,heavy]=entities;
      const rows=[light,medium,heavy].flatMap(({id})=>{
        const [x,y,z]=raw.entity_info(id);
        return [id,0,0,-12,x+.5,y,z];
      });
      assert.equal(raw.apply_loads(new Float32Array(rows),false),3);
      assert.equal(raw.entity_info(light.id)[12],-6);
      assert.equal(raw.entity_info(medium.id)[12],-2);
      assert.ok(Math.abs(raw.entity_info(heavy.id)[12]+2/3)<1e-5);
      assert.ok(raw.entity_info(light.id)[14]>0);
      assert.equal(raw.radial_impulse(0,0,6,3,12),3);
      for(let i=0;i<2*hz;i++) raw.step();
      const [x,y,z]=raw.entity_info(ball.id);
      assert.ok(x< -4 && y>0 && z> -3);
      for(const {id} of entities) assert.ok(raw.entity_info(id).every(Number.isFinite));
      hashes.push(raw.state_hash());
    } finally {engine.dispose();}
  }
  assert.equal(hashes[0],hashes[1]);
});

function run(scenario: SandboxScenario, ticks: number, onTick?: (e: EngineBridge, t: number) => void) {
  const engine = new EngineBridge(runtime, 0, 60);
  const sandbox = buildSandbox(engine.raw, scenario);
  for (let t = 0; t < ticks; t++) {
    engine.raw.step();
    onTick?.(engine, t);
  }
  return { engine, sandbox };
}

test('every sandbox scenario is deterministic and stays finite', () => {
  for (const scenario of Object.keys(SANDBOX_SCENARIOS) as SandboxScenario[]) {
    const hashes: string[] = [];
    for (let k = 0; k < 2; k++) {
      const { engine, sandbox } = run(scenario, 300);
      try {
        for (const e of sandbox.entities) {
          const info = engine.raw.entity_info(e.id);
          assert.ok(info.slice(0, 3).every(Number.isFinite), `${scenario} ${e.id}`);
          assert.ok(Math.abs(info[0]) < sandbox.halfExtent && Math.abs(info[2]) < sandbox.halfExtent, `${scenario}: ${e.id} left the arena`);
          assert.ok(info[1] > -0.01, `${scenario}: ${e.id} fell through the floor (y=${info[1]})`);
        }
        hashes.push(engine.raw.state_hash());
      } finally {
        engine.dispose();
      }
    }
    assert.equal(hashes[0], hashes[1], scenario);
  }
});

test('head-on: begin event with impulse, cars separate', () => {
  const events: string[] = [];
  const { engine, sandbox } = run('head-on', 120, (e) => {
    for (const ev of readEvents(e.raw, runtime.memory)) if (ev.kind === 'begin') events.push(`${ev.a}-${ev.b}:${ev.impulse > 0}`);
  });
  try {
    assert.deepEqual(events, ['1-2:true']);
    const [a, b] = sandbox.entities.map((x) => engine.raw.entity_info(x.id));
    assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) >= 2.4 - 0.05);
  } finally {
    engine.dispose();
  }
});

test('high speed: the 300 m/s ball stays in front of the thin wall', () => {
  const { engine, sandbox } = run('high-speed', 120);
  try {
    const ball = sandbox.entities.find((x) => x.shape === 'sphere')!;
    assert.ok(engine.raw.entity_info(ball.id)[2] < 10, 'tunneled');
  } finally {
    engine.dispose();
  }
});

test('resting: spheres and the box stack do not move after settling', () => {
  const { engine, sandbox } = run('resting', 120);
  try {
    const before = sandbox.entities.map((x) => engine.raw.entity_info(x.id).slice(0, 3));
    for (let t = 0; t < 600; t++) engine.raw.step();
    sandbox.entities.forEach((x, i) => {
      if (x.shape === 'car') return;
      const now = engine.raw.entity_info(x.id);
      const d = Math.hypot(now[0] - before[i][0], now[1] - before[i][1], now[2] - before[i][2]);
      assert.ok(d < 1e-3, `${x.shape} ${x.id} moved ${d}`);
    });
  } finally {
    engine.dispose();
  }
});
