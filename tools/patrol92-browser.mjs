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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="stealth"]')});
  await scenario.selectOption('stealth');
  const wait=async(selector,text)=>page.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[selector,text]);
  await wait('#patrol-result','Unentdeckt');
  await page.click('#patrol-ball');
  await page.click('#btn-play');
  await wait('#guard-0','Geräusch prüfen');
  await wait('#guard-1','Patrouille');
  await wait('#guard-0','Suche');
  await wait('#guard-0','Rückkehr');
  await page.evaluate(()=>window.playground.setRunning(false));
  await page.uncheck('#patrol-debug');
  await page.check('#patrol-debug');
  await page.click('#btn-reset');
  assert.ok(await page.isEnabled('#patrol-ball'));
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  await page.click('#btn-play');
  await wait('#patrol-result','Entdeckt');
  await page.evaluate(()=>window.playground.setRunning(false));
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  const tasks=await page.locator('[id^="guard-"]').allTextContents();
  assert.ok(tasks.includes('Verfolgung') && tasks.some(t=>t.includes('Funk')));
  await page.click('#btn-reset');
  await page.evaluate(()=>{
    const r=window.playground.scene.engine.raw;
    for(const [x,y,t] of [[0,0,1],[-1,0,6],[0,1,12],[1,0,6]]) {
      r.set_input(x,y,8);
      for(let i=0;i<t*r.tick_rate;i++)r.step();
    }
  });
  await wait('#patrol-result','Ziel unentdeckt erreicht');
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#patrol-result').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Patrol, distraction, search, return, radio, stealth finish and scene change OK');
} finally {await browser.close();}
