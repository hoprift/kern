import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controls, rebind, settings, axis } from '../src/controls.ts';
import { lighting, MIXES } from '../src/environment.ts';
import { Visibility } from '../src/visibility.ts';
import { setupRacing, testTrack } from '../src/track.ts';
import { EngineBridge } from '../src/engine-bridge.ts';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { courseCheck } from '../../../tools/shared-check.ts';

test('lighting profiles and opt-in effects stay within their display budgets', () => {
  assert.equal(settings().bloom, false);
  assert.equal(settings().shadows, true);
  const custom = settings({ version: 1, bloom: true, shadows: false });
  assert.ok(custom.bloom && !custom.shadows);
  for (let hour = 0; hour <= 24; hour += .5) {
    const clear = lighting(hour, 'clear'), wet = lighting(hour, 'rain'), mist = lighting(hour, 'mist');
    assert.ok(clear.fogStart > wet.fogStart && wet.fogStart > mist.fogStart);
    assert.ok(clear.intensity >= wet.intensity && clear.fill <= wet.fill);
    assert.ok(clear.exposure >= 1 && mist.exposure < 1.3);
  }
});

test('settings migration, invalid storage and conflicting bindings', () => {
  assert.equal(settings({ version: 1, quality: 'ultra' }).quality, 'ultra');
  assert.equal(settings({ version: 1, quality: '__proto__' }).quality, 'high');
  assert.deepEqual(settings({ version: 0, volume: 0.3 }), settings());
  const cfg = settings({ version: 1, keys: { left: 42 }, deadzone: Infinity, volume: 2, weather: 'bad' });
  assert.equal(cfg.deadzone, 0.16);
  assert.equal(cfg.volume, 1);
  assert.equal(cfg.weather, 'clear');
  assert.equal(rebind(cfg.keys, 'forward', 'KeyR'), false);
  assert.ok(rebind(cfg.keys, 'forward', 'KeyS'));
  assert.equal(cfg.keys.back, 'KeyW');
  assert.ok(rebind(cfg.keys, 'primary', 'Mouse2'));
  assert.deepEqual(settings(JSON.parse(JSON.stringify(cfg))), cfg);
  const x = controls(new Set(['KeyS', 'Mouse2']), cfg);
  assert.equal(x.y, 1);
  assert.equal(x.keys.space, true);
});

test('analog sticks, trigger braking and button mapping', () => {
  const cfg = settings();
  const buttons = Array.from({ length: 8 }, (_, i) => ({ value: [1, 2, 4, 6].includes(i) ? 1 : 0 }));
  const s = controls(new Set(), cfg, { axes: [0.1, 0, 1, -1], buttons });
  assert.equal(s.x, 0);
  assert.equal(s.y, -1);
  assert.deepEqual([s.lookX, s.lookY], [1, 1]);
  assert.deepEqual(s.keys, { space: false, shift: true, crouch: true, use: true, attack:false,
    roll:false,swap:false,reload:false,heal:false,boost:false });
  for (const [action,index] of [['roll',5],['swap',12],['reload',13],['heal',14],['boost',15]] as const) {
    const pad=Array.from({length:16},(_,i)=>({value:Number(i===index)}))
    const sample=controls(new Set(),cfg,{axes:[],buttons:pad})
    assert.equal(sample.keys[action],true)
    assert.equal(Object.values(sample.keys).filter(Boolean).length,1)
  }
  buttons[3].value=1
  assert.ok(controls(new Set(),cfg,{axes:[],buttons}).keys.attack)
  const legacy={...cfg.keys,attack:undefined,forward:'KeyF'}
  const migrated=settings({version:1,keys:legacy})
  assert.equal(migrated.keys.forward,'KeyF')
  assert.equal(migrated.keys.attack,'KeyG')
  assert.equal(axis(NaN, 0.1), 0);
  assert.equal(axis(-2, 0.1), -1);
  assert.equal(controls(new Set(), cfg, null).x, 0);
});

test('weather and audio profiles vary independently', () => {
  assert.ok(lighting(12, 'clear').intensity > lighting(0, 'clear').intensity);
  assert.ok(lighting(12, 'mist').distance < lighting(12, 'rain').distance);
  assert.ok(lighting(6, 'rain').rain > 0);
  assert.ok(MIXES.focus.motor < MIXES.natural.motor);
  assert.ok(MIXES.quiet.events < MIXES.focus.events);
});

test('LOD and culling keep stable indices and conservative scaled bounds', () => {
  const data = new Float32Array(64);
  for (const [i, x] of [-3, -1.5, 2, 100].entries()) {
    data[16 * i] = i === 1 ? 2 : 1;
    data[16 * i + 12] = x;
  }
  const s = { count: 4, data, stride: 16, ids: Uint32Array.of(101, 2, 5, 12) };
  const v = new Visibility(4),
    eye = { x: 0, y: 0, z: 0 };
  v.classify(s, eye, [{ normal: { x: 1, y: 0, z: 0 }, constant: 0 }], 10, 1);
  assert.deepEqual([...v.near.slice(0, v.nearCount)], [1, 2]);
  assert.equal(v.farCount, 1);
  assert.equal(s.ids[v.far[0]], 12);
  v.classify(s, eye, [], 120, 1);
  assert.deepEqual([v.nearCount, v.farCount], [4, 0]);
  assert.throws(() => v.classify({ ...s, stride: 10 }, eye, [], 10, 1));
});

test('bot finishes collision-free replay, old manual setups remain compatible', async () => {
  const rt = await loadNodeRuntime();
  const course = courseCheck(rt);
  assert.ok(course.ok && course.checkpoints === 60);
  const hashes = [2, 3].map((version) => {
    const engine = new EngineBridge(rt, 110, 60);
    try {
      setupRacing(engine, testTrack(), undefined, version);
      engine.raw.set_input(0.1, 1, 0);
      for (let i = 0; i < 120; i++) engine.raw.step();
      return engine.raw.state_hash();
    } finally {
      engine.dispose();
    }
  });
  assert.equal(hashes[0], hashes[1]);
});
