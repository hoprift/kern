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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="queries"]')});
  await scenario.selectOption('queries');
  await page.waitForSelector('#query-2');
  const counts=()=>page.locator('output[id^="query-"]').evaluateAll(nodes=>nodes.map(n=>parseInt(n.textContent)));
  assert.deepEqual(await counts(),[3,4,4]);
  await page.uncheck('#query-triggers');
  assert.deepEqual(await counts(),[2,3,3]);
  await page.selectOption('#query-layers','4');
  assert.deepEqual(await counts(),[1,2,2]);
  await page.selectOption('#query-mode','overlap');
  assert.deepEqual(await counts(),[0,1,1]);
  await page.fill('#query-x','5.7');
  assert.deepEqual(await counts(),[1,1,1]);
  await page.fill('#query-radius','.2');
  await page.click('#btn-reset');
  assert.deepEqual(await counts(),[1,1,1]);
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#query-2').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Edge cast, trigger, layer, overlap, reset and scene change OK');
} finally {await browser.close();}
