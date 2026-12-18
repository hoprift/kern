import { chromium } from '../../shooter/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--enable-gpu','--use-angle=d3d11'],
});
try {
  const page = await browser.newPage({viewport:{width:1280,height:760}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:5173/?scene=racing');
  const ready = () => page.waitForFunction(() => window.playground?.scene != null);
  await ready();
  const intensity = async key => {
    await page.click('#preferences');
    const slider = page.locator('label').filter({hasText:'Verfolger-Effekte'}).locator('input');
    await slider.press(key);
    await page.keyboard.press('Escape');
  };
  await intensity('Home');
  await page.reload();
  await ready();
  assert.equal(await page.evaluate(()=>window.playground.viewport.rig.vehicleIntensity),0);
  const drive = async (course,hz) => {
    await page.selectOption('#wheel-course',course);
    await ready();
    return page.evaluate(({course,hz})=>{
      const pg = window.playground, scene = pg.scene, raw = scene.engine.raw, v = pg.viewport;
      v.rig.resetChase();
      const target = scene.cameraTarget();
      const dt = 1/hz;
      raw.set_input(0,1,0);
      let air = false, landed = false, maxFov = 0, yaw = 0, reverse = false;
      for (let frame=1;frame<=hz*4;frame++) {
        if (course==='split' && frame===hz+1) raw.set_input(.7,1,1);
        if (!course && frame===hz+1) raw.set_input(0,-1,0);
        while (raw.tick < Math.floor(frame*raw.tick_rate/hz)) raw.step();
        scene.apply(scene.transfer());
        scene.frame(dt);
        v.updateCamera(dt,target);
        const m = target.vehicle;
        if (m.load === 0 && raw.tick>1) air=true;
        if (air && m.load>0) landed=true;
        if (m.forward < -1) reverse = true;
        yaw = Math.max(yaw,Math.abs(m.yawRate));
        maxFov = Math.max(maxFov,v.camera.fov);
        if (![...v.camera.position.toArray(),...v.camera.quaternion.toArray(),v.camera.fov].every(Number.isFinite))
          throw Error('Invalid pose');
      }
      return {hash:raw.state_hash(),air,landed,maxFov,yaw,reverse};
    },{course,hz});
  };
  const still = await drive('split',60);
  assert.equal(still.maxFov,60);
  await intensity('End');
  for (const hz of [30,60,120]) {
    const ramp = await drive('ramp',hz);
    const turn = await drive('split',hz);
    const reverse = await drive('',hz);
    console.log(hz,ramp,turn,reverse);
    assert.ok(ramp.landed && ramp.maxFov>62);
    assert.ok(turn.yaw>.2 && turn.maxFov>62);
    assert.equal(turn.hash,still.hash);
    assert.ok(reverse.reverse);
  }
  await page.selectOption('#camera-select','vehicle.chase-far');
  await page.waitForFunction(()=>window.playground.viewport.cameraMode==='vehicle.chase-far');
  await page.evaluate(()=>window.playground.reset());
  await page.waitForFunction(()=>window.playground.viewport.camera.fov<60.1);
  mkdirSync('.engine',{recursive:true});
  await page.locator('#viewport canvas').first().screenshot({path:'.engine/chase82.png'});
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
