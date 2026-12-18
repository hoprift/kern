// M10: sandbox scenarios through the real WASM build – determinism, events,
// anti-tunneling and bounds, the same worlds the playground shows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { buildSandbox, readEvents, SANDBOX_SCENARIOS, spawnBody, type SandboxScenario } from '../src/physics.ts';

const runtime = await loadNodeRuntime();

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
