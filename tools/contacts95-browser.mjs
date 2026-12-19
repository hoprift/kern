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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="lab"]')});
  await scenario.selectOption('lab');
  await page.waitForSelector('#lab-peak');
  const angle=async()=>parseFloat(await page.textContent('#lab-angle'));
  await page.waitForFunction(()=>document.querySelector('#lab-angle').textContent==='0.00°');
  await page.keyboard.press('n');
  await page.waitForFunction(()=>parseFloat(document.querySelector('#lab-peak').textContent)>1700);
  assert.ok(Number(await page.textContent('#lab-count'))>=8);
  const stopped=await angle();
  assert.ok(stopped>35&&stopped<45);
  await page.uncheck('#lab-vectors');
  await page.check('#lab-vectors');
  async function drop(mode){
    await page.selectOption('#lab-bounce',mode);
    return page.evaluate(async ()=>{
      const {scene,measure}=window.playground;
      const r=scene.engine.raw;
      if(r.tick!==0) throw Error('Reset failed');
      for(let i=0;i<r.tick_rate*1.5;i++)r.step();
      await measure(4);
      return r.entity_info(scene.sandbox.lab.drops[1])[1];
    });
  }
  assert.ok(await drop('1')<.71);
  assert.ok(await drop('0')>2.9);
  await page.click('#btn-reset');
  await page.waitForFunction(()=>document.querySelector('#lab-count').textContent==='0');
  assert.equal(await angle(),0);
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#lab-count').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Edge strike, contact probes, material change, reset and scene change OK');
} finally {await browser.close();}
