import assert from 'node:assert/strict';
import {chromium} from '../../shooter/node_modules/playwright/index.mjs';

const browser=await chromium.launch({
  executablePath:process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--enable-gpu','--use-angle=d3d11'],
});
try {
  const page=await browser.newPage({viewport:{width:1360,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:5173/?scene=sandbox');
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="camera"]')});
  await scenario.selectOption('camera');
  const state=text=>page.waitForFunction(t=>document.querySelector('#cam-state')?.textContent===t,text);
  await state('Körper');
  const distance=async()=>parseFloat(await page.textContent('#cam-length'));
  const before=await distance();
  assert.ok(before>3 && before<3.3);
  const sliders=page.locator('#cam-panel input[type="range"]');
  await sliders.nth(1).fill('.75');
  await page.waitForFunction(()=>parseFloat(document.querySelector('#cam-length').textContent)<3);
  await page.uncheck('#cam-debug');
  await page.check('#cam-debug');
  await page.selectOption('#camera-select','vehicle.chase');
  await page.waitForFunction(()=>window.playground.viewport.camera.position.z>.5);
  await page.click('#btn-play');
  await state('Rückkehr');
  await state('Frei');
  assert.ok(await distance()>9);
  await page.waitForFunction(()=>window.playground.viewport.camera.position.z < -5);
  await page.evaluate(()=>window.playground.setRunning(false));
  await page.click('#btn-reset');
  await state('Körper');
  await page.selectOption('#camera-select','orbit');
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#cam-panel').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Edge camera volume, profile, moving barrier, chase view, reset and scene change OK');
} finally {await browser.close();}
