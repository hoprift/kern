import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadMix } from '../src/road-audio.ts';
import { MATERIALS } from '../src/materials.ts';
import { tyreContact, tyreResponse } from '../src/tyres.ts';
import { settings } from '../src/controls.ts';

test('road sound follows contact load, speed, slip and water independently of visuals', () => {
  const m = new RoadMix(), wheels = Array.from({length:4},tyreContact);
  const surfaces = [MATERIALS.asphalt,MATERIALS.grass,MATERIALS.sand,MATERIALS.wet_asphalt];
  wheels.forEach((c,i) => {
    c.load = .25;
    c.slip = 5;
    tyreResponse(c,surfaces[i],24,0);
  });
  m.sample(0,24,wheels);
  assert.deepEqual([m.asphalt,m.grass,m.sand,m.water],[.5,.25,.25,.25]);
  assert.ok(m.squeal>0 && m.squeal<.5);
  wheels[1].load = 0;
  m.sample(.05,6,wheels);
  assert.equal(m.grass,0);
  assert.ok(m.asphalt<.5 && m.sand>0);
  m.sample(.1,0,wheels);
  assert.equal(m.asphalt+m.grass+m.sand+m.water+m.squeal,0);
  assert.equal(settings({version:1}).roadVolume,.8);
  assert.equal(settings({version:1,roadVolume:2}).roadVolume,1);
  assert.equal(settings({version:1,roadVolume:0}).roadVolume,0);
});

test('bumps and landings trigger once, never on a seek, pause or initial sample', () => {
  for (const hz of [60,120]) {
    const m = new RoadMix(), c = tyreContact();
    let tick = 0;
    const frame = (load:number) => {
      c.load = load;
      m.sample(++tick/hz,12,[c]);
      return m.thump;
    };
    assert.equal(frame(1),0);
    assert.ok(frame(3)>0);
    assert.equal(frame(3),0);
    for(let i=0;i<hz/2;i++) {
      frame(0);
      assert.equal(m.asphalt,0);
    }
    assert.ok(frame(1)>.4);
    m.sample(tick/hz,12,[c]);
    assert.equal(m.thump,0);
    frame(0);
    tick += hz;
    assert.equal(frame(3),0);
    tick = 0;
    assert.equal(frame(4),0);
    m.reset();
    assert.equal(m.asphalt,0);
    assert.equal(frame(3),0);
  }
});
