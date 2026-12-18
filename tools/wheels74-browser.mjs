import assert from 'node:assert/strict';
import { chromium } from '../../shooter/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/?scene=racing');
  const ready = () => page.waitForFunction(() => window.playground?.scene != null);
  await ready();
  await page.selectOption('#wheel-course', 'split');
  await ready();
  await page.click('#btn-step');
  await page.waitForFunction(() => document.querySelector('#wheel-status')?.textContent.includes('4/4'));
  assert.deepEqual(await page.locator('#wheel-data td:last-child').allTextContents(), ['1.00','0.65','1.00','0.65']);
  await page.selectOption('#wheel-course', 'ramp');
  await ready();
  const buttons = page.locator('#replay-controls button');
  await buttons.nth(0).click();
  await page.waitForFunction(() => window.playground.scene?.engine.raw.is_recording);
  const flight = await page.evaluate(() => {
    const pg = window.playground;
    pg.setRunning(false);
    const { engine, vehicleId } = pg.scene;
    const raw = engine.raw;
    raw.set_input(0,1,0);
    for(let i=0;i<300;i++) {
      raw.step();
      raw.vehicle_telemetry(vehicleId);
      const data = new Float32Array(pg.memory.buffer, raw.wheels_ptr(), 18);
      if (data[7]+data[10]+data[13]+data[16] === 0 && raw.entity_info(vehicleId)[1] > 2)
        return { tick:raw.tick, hash:raw.state_hash() };
    }
  });
  assert.ok(flight);
  await page.waitForFunction(() => document.querySelector('#wheel-status').textContent.includes('Flugphase'));
  await page.evaluate(() => {
    const raw = window.playground.scene.engine.raw;
    for(let i=0;i<100;i++) raw.step();
  });
  await buttons.nth(1).click();
  await page.selectOption('#wheel-course', '');
  await ready();
  // Replay the dry recording in rain. Appearance must not affect contacts.
  await page.click('#preferences');
  await page.getByLabel('Wetter').selectOption('rain');
  await page.getByLabel('3D-Ton').check();
  await page.keyboard.press('Escape');
  await buttons.nth(2).click();
  await page.waitForFunction(() => window.playground.scene?.engine.raw.playback_status()[0]);
  await page.waitForFunction(() => window.playground.scene?.ctx.atmosphere.sound?.road?.active);
  // Exercise manual chase recovery independently of the automatic director.
  await page.selectOption('#camera-select','vehicle.chase');
  await page.evaluate(() => {
    window.playground.setRunning(false);
    window.playground.scene.engine.raw.run_playback_to_end();
  });
  await page.fill('#tick-number', String(flight.tick));
  await page.click('#tick-go');
  await page.waitForFunction(t => window.playground.scene?.engine.raw.tick === t, flight.tick);
  assert.equal(await page.inputValue('#wheel-course'), 'ramp');
  assert.equal(await page.evaluate(() => window.playground.viewport.surfaces.wetness.value), 1);
  assert.equal(await page.evaluate(() => window.playground.scene.engine.raw.state_hash()), flight.hash);
  assert.equal(await page.evaluate(() => window.playground.scene.ctx.atmosphere.sound.road.active),false);
  assert.equal(await page.evaluate(() => window.playground.scene.ctx.atmosphere.sound.motor.active),false);
  assert.deepEqual(await page.evaluate(() => ['tyre-tracks','tyre-spray'].map(name =>
    window.playground.viewport.root.getObjectByName(name).geometry.drawRange.count)),[0,0]);
  for (const tick of [flight.tick,flight.tick+70]) {
    if (tick !== flight.tick) {
      await page.fill('#tick-number', String(tick));
      await page.click('#tick-go');
      await page.waitForFunction(t => window.playground.scene?.engine.raw.tick === t, tick);
    }
    const camera = await page.evaluate(async () => {
      const {viewport,scene,measure} = window.playground;
      await measure(3);
      const target = scene.cameraTarget();
      return {distance: viewport.camera.position.distanceTo(target.position),
        speed:viewport.rig.speed, expected:Math.hypot(target.vehicle.forward,target.vehicle.lateral),
        transitioning:viewport.rig.transitioning};
    });
    assert.ok(camera.distance>0 && camera.distance<12);
    assert.equal(camera.speed,camera.expected);
    assert.equal(camera.transitioning,false);
  }
  console.log('Split grip, ramp replay and chase camera seeks OK');
  await buttons.nth(1).click();
  await page.selectOption('#scene-select', 'forma');
  await ready();
  await page.selectOption('#forma-map', 'kern-valley');
  await ready();
  // Reproduce the approach to the fountain in the Valley screenshot.
  const pose=await page.evaluate(async()=>{
    const {scene,measure}=window.playground;
    const raw=scene.engine.raw;
    raw.set_input(0,1,0);
    for(let i=0;i<37;i++) raw.step();
    await measure(3);
    const car=scene.car.root;
    const corners=[-.9,.9].map(x=>car.localToWorld(car.position.clone().set(x,0,2.1)).z);
    const gaps=scene.car.wheels.map(w=>{
      const p=w.getWorldPosition(car.position.clone());
      const ground=raw.raycast(p.x,p.y+1,p.z,0,-1,0,3)[3];
      return p.y-w.geometry.parameters.radiusTop-ground;
    });
    return {front:Math.min(...corners),gaps};
  });
  assert.ok(Math.abs(pose.front-3.6)<.002,JSON.stringify(pose));
  assert.ok(pose.gaps.every(g=>Math.abs(g)<.002),JSON.stringify(pose));
  await page.check('#forma-wheels');
  await ready();
  await page.click('#btn-step');
  await page.waitForFunction(() => document.querySelector('#wheel-status')?.textContent.includes('belastet'));
  assert.equal(await page.evaluate(() => window.playground.scene.replayMeta().setup), 6);
  assert.deepEqual(errors, []);
  console.log('Forma Valley OK');
} finally {
  await browser.close();
}
