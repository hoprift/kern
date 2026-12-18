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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="joints"]')});
  await scenario.selectOption('joints');
  await page.waitForSelector('#joint-3');
  await page.click('#btn-play');
  await page.waitForFunction(()=>parseFloat(document.querySelector('#joint-1').textContent)>10);
  await page.click('#joint-debug');
  await page.click('#joint-push');
  await page.click('#joint-break');
  await page.waitForFunction(()=>document.querySelector('#joint-break').disabled);
  assert.match(await page.textContent('#joint-3'),/Gerissen/);
  await page.evaluate(()=>window.playground.setRunning(false));
  await page.click('#btn-reset');
  await page.waitForFunction(()=>!document.querySelector('#joint-break').disabled);
  assert.doesNotMatch(await page.textContent('#joint-3'),/Gerissen/);
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#joint-3').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Edge hinge, debug, impulse, rope failure, reset and scene change OK');
} finally {await browser.close();}
