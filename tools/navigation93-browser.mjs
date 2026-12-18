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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="navigation"]')});
  await scenario.selectOption('navigation');
  const wait=async(selector,text)=>page.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[selector,text]);
  await wait('#patrol-result','Unentdeckt');
  async function advance(key,seconds) {
    await page.click('#nav-'+key);
    assert.ok(await page.isDisabled('#nav-'+key));
    await page.evaluate(async seconds=>{
      const {scene,measure}=window.playground;
      const r=scene.engine.raw;
      for(let i=0;i<seconds*r.tick_rate;i++)r.step();
      await measure(3);
    },seconds);
  }
  await advance('crate',2);
  await wait('#guard-0','Plan');
  await advance('vehicle',2);
  await wait('#guard-0','blockiert');
  await page.uncheck('#patrol-debug');
  await page.check('#patrol-debug');
  await advance('gate',1);
  await wait('#guard-0','Geräusch prüfen · Plan');
  assert.equal(await page.evaluate(()=>window.playground.scene.engine.raw.entity_count),14);
  await page.click('#btn-reset');
  for(const key of ['gate','crate','vehicle']) assert.ok(await page.isEnabled('#nav-'+key));
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#patrol-result').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Navigation, obstruction, fracture, debug, reset and scene change OK');
} finally {await browser.close();}
