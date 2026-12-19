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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="load"]')});
  await scenario.selectOption('load');
  await page.selectOption('#load-count','5000');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5001);
  await page.selectOption('#load-mode','contacts');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5000);
  await page.click('#physics-step');
  assert.match(await page.textContent('#physics-total'),/Tick 1 ·/);
  assert.equal(await page.locator('#physics-phases > div').count(),9);
  assert.ok(await page.evaluate(()=>window.playground.scene.engine.raw.pair_candidates>10000));
  await page.click('#physics-step');
  assert.match(await page.textContent('#physics-total'),/Tick 2 ·/);
  await scenario.selectOption('wall');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===241);
  assert.equal(await page.textContent('#physics-total'),'');
  await page.click('#physics-step');
  assert.equal(await page.locator('#physics-phases > div').count(),9);
  assert.deepEqual(errors,[]);
  console.log('Physics profile OK');
}finally{await browser.close();}
