import test from 'node:test';
import assert from 'node:assert/strict';
import { MotorState, outputCurve } from '../src/motor-audio.ts';
import { settings } from '../src/controls.ts';

test('motor layers follow acceleration, upshifts, hysteresis, coast and reverse', () => {
  for (const hz of [60,120]) {
    const m = new MotorState();
    let tick = 0;
    const drive = (v:number) => m.sample(tick++/hz,v);
    drive(0);
    assert.ok(m.rpm>800 && m.rpm<900 && m.load===0);
    for(let i=1;i<=hz;i++) drive(10.9*i/hz);
    const high = m.rpm;
    assert.ok(high>5400 && m.load>.9);
    drive(11.1);
    assert.equal(m.shift,1);
    assert.equal(m.gear,2);
    for(let i=0;i<hz/2;i++) drive(10.9);
    assert.equal(m.gear,2);
    assert.ok(m.rpm<high-1000 && m.load<.15);
    drive(8);
    assert.equal(m.gear,1);
    drive(-5);
    assert.ok(m.reverse>0);
    m.sample(0,32);
    assert.equal(m.reverse,0);
    assert.equal(m.gear,4);
    assert.equal(m.shift,0);
    m.reset();
    assert.equal(m.load+m.shift+m.reverse,0);
  }
});

test('motor volume migration and symmetric, monotonic peak protection', () => {
  assert.equal(settings({version:1}).motorVolume,.8);
  assert.equal(settings({version:1,motorVolume:-1}).motorVolume,0);
  assert.equal(settings({version:1,motorVolume:2}).motorVolume,1);
  const c = outputCurve();
  assert.equal(c[3072],.5);
  for (let i=1;i<c.length;i++) {
    assert.ok(c[i]>=c[i-1] && Math.abs(c[i])<1);
    assert.equal(c[i]+c[c.length-1-i],0);
  }
});
