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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="terrain"]')});
  await scenario.selectOption('terrain');
  await page.waitForSelector('#terrain-2');
  const sliders=page.locator('#terrain-panel input[type="range"]');
  const rim=()=>page.textContent('#terrain-2');
  assert.equal(await rim(),'4.74 m');
  await sliders.nth(1).fill('1.50');
  assert.equal(await rim(),'Durchgang frei');
  await sliders.nth(1).fill('.6');
  await sliders.first().fill('.3');
  assert.equal(await rim(),'Durchgang frei');
  await sliders.first().fill('1');
  assert.equal(await rim(),'4.60 m');
  await page.uncheck('#terrain-grid');
  await page.click('#btn-reset');
  assert.equal(await rim(),'4.60 m');
  await page.check('#terrain-grid');
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#terrain-panel').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Edge slope, opening, radius, grid, reset and scene change OK');
} finally {await browser.close();}
