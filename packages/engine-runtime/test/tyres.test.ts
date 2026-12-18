import test from 'node:test';
import assert from 'node:assert/strict';
import { locateTyres, tyreContact, tyreResponse } from '../src/tyres.ts';
import { MATERIALS } from '../src/materials.ts';

test('tyre contacts follow wheel order, travel and steering', () => {
  const wheels = Array.from({length:4}, tyreContact);
  const packet = new Float32Array(18);
  packet[6] = .125;
  packet[7] = .25;
  packet[4] = -9;
  const motion = {x:0,z:0,yaw:0,forwardSpeed:12,lateralSpeed:0,steer:.3,yawRate:0,drifting:false};
  locateTyres(wheels,motion,.5,1.3,packet);
  assert.deepEqual(wheels.map(c => [c.x,c.z]),[[.95,1.3],[-.95,1.3],[.95,-1.3],[-.95,-1.3]]);
  assert.equal(wheels[0].y,.125);
  assert.ok(wheels[0].slip>3 && wheels[2].slip===0);
  assert.equal(wheels[0].brake,9);
  locateTyres(wheels,{...motion,yaw:Math.PI/2,forwardSpeed:-12,drifting:true},.5,1.3,packet);
  assert.ok(Math.abs(wheels[0].x-1.3)<1e-6);
  assert.equal(wheels[0].brake,0);
  assert.ok(wheels[2].slip>0);
});

test('no airborne or stationary emission, separate dry, sliding and wet responses', () => {
  const c = tyreContact();
  c.load = .25;
  tyreResponse(c,MATERIALS.asphalt,14,0);
  assert.equal(c.dust+c.spray+c.mark,0);
  tyreResponse(c,MATERIALS.grass,14,0);
  assert.ok(c.dust>0 && c.mark>0 && c.spray===0);
  c.slip = 5;
  tyreResponse(c,MATERIALS.asphalt,14,0);
  assert.ok(c.mark>.5);
  tyreResponse(c,MATERIALS.wet_asphalt,14,0);
  assert.ok(c.spray>0 && c.dust===0);
  c.slip = 0;
  c.brake = 12;
  tyreResponse(c,MATERIALS.asphalt,12,0);
  assert.ok(c.mark>.5);
  tyreResponse(c,MATERIALS.sand,0,1);
  assert.equal(c.mark+c.dust+c.spray,0);
  c.load = 0;
  tyreResponse(c,MATERIALS.grass,30,.5);
  assert.equal(c.mark+c.dust+c.spray,0);
});
