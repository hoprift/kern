import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dampness, finishes, formaFinish } from '../src/finishes.ts';
import { MATERIALS } from '../src/materials.ts';
import { settings } from '../src/controls.ts';

test('visual finishes cover contact materials without changing contact IDs', () => {
  for (const id of Object.keys(MATERIALS)) assert.ok(Object.hasOwn(finishes,id));
  assert.equal(formaFinish('terrain_roads'),'asphalt');
  assert.equal(formaFinish('steel_dark'),'metal');
  assert.equal(formaFinish('parquet'),'wood');
  for (const name of ['terrain','water','steel_dark.001','__proto__']) assert.equal(formaFinish(name),undefined);
  for (const f of Object.values(finishes)) {
    assert.ok(f.wetRoughness < f.roughness && f.wetRoughness >= 0);
    assert.ok(f.darkening > 0 && f.darkening < 1);
  }
  assert.ok(finishes.wet_asphalt.alwaysWet && !finishes.asphalt.alwaysWet);
  assert.equal(settings({version:1}).reflections,true);
  assert.equal(settings({version:1,reflections:false}).reflections,false);
});

test('rain wets surfaces faster than they dry and is independent of frame rate', () => {
  const wet = dampness(0,true,1);
  assert.ok(wet > 1 - dampness(1,false,1));
  assert.ok(wet > 0 && wet < 1);
  let split = 0;
  for (let i=0;i<120;i++) split = dampness(split,true,1/120);
  assert.ok(Math.abs(split-wet)<1e-12);
  assert.equal(dampness(wet,false,10),0);
  assert.equal(dampness(0,true,10),1);
});
