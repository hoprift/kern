import assert from 'node:assert/strict';
import { chromium } from '../../shooter/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';

const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--enable-gpu','--use-angle=d3d11'],
});
try {
  const page = await browser.newPage({viewport:{width:1360,height:840}});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if(m.type()==='error') console.error(m.location().url,m.text()); });
  await page.goto('http://127.0.0.1:5173/?scene=racing');
  await page.waitForFunction(()=>window.playground?.scene);
  await page.selectOption('#wheel-course','ramp');
  await page.waitForFunction(()=>window.playground.scene);
  const buttons = page.locator('#replay-controls button');
  await buttons.nth(0).click();
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.is_recording);
  const hash = await page.evaluate(()=>{
    const pg = window.playground, raw = pg.scene.engine.raw;
    pg.setRunning(false);
    while(raw.tick<720) {
      raw.set_input(0,raw.tick<160?1:0,0);
      raw.step();
    }
    return raw.state_hash();
  });
  await buttons.nth(1).click();
  await buttons.nth(2).click();
  await page.waitForFunction(()=>window.playground.viewport.cameraMode==='replay.director');
  await page.evaluate(()=>window.playground.setRunning(false));
  const read = () => page.evaluate(async ()=>{
    const {viewport:v,measure} = window.playground;
    await measure(3);
    return {shot:document.querySelector('#director-shot').textContent,
      pose:[...v.camera.position.toArray(),...v.camera.quaternion.toArray(),v.camera.fov]};
  });
  async function seek(tick) {
    await page.fill('#tick-number',String(tick));
    await page.click('#tick-go');
    await page.waitForFunction(t=>window.playground.scene?.engine.raw.tick===t,tick);
    return read();
  }
  mkdirSync('.engine/director83',{recursive:true});
  const first = await seek(110);
  console.log(first);
  assert.match(first.shot,/Sprung/);
  await page.screenshot({path:'.engine/director83/ramp.png'});
  const next = await seek(235);
  assert.notEqual(next.shot,first.shot);
  assert.deepEqual(await seek(110),first);
  await page.keyboard.press('v');
  assert.equal(await page.inputValue('#camera-select'),'vehicle.chase');
  await page.selectOption('#camera-select','vehicle.hood');
  await seek(30);
  assert.equal(await page.inputValue('#camera-select'),'vehicle.hood');
  await page.click('#director-toggle');
  assert.deepEqual(await seek(110),first);
  await seek(720);
  const end = await page.evaluate(()=>window.playground.scene.engine.raw.state_hash());
  assert.equal(end,hash);
  await buttons.nth(1).click();
  assert.equal(await page.locator('#director-toggle').isVisible(),false);
  assert.equal(await page.locator('#camera-select option[value="replay.director"]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Replay seeks, manual override, restoration, stop and final hash OK',hash);
} finally { await browser.close(); }
