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
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="perception"]')});
  await scenario.selectOption('perception');
  const expectText=async (id,value)=>page.waitForFunction(([selector,text])=>
    document.querySelector(selector)?.textContent.includes(text),['#observer-'+id,value]);
  await expectText('state','Ruhig');
  await page.click('#observer-ball');
  await page.click('#btn-play');
  await expectText('heard','Aufprall');
  await expectText('state','Aufmerksam');
  await expectText('target','Kein Sichtkontakt');
  await expectText('state','Ruhig');
  await page.click('#observer-blast');
  await expectText('target','Figur sichtbar');
  await page.evaluate(()=>window.playground.setRunning(false));
  await page.uncheck('#observer-debug');
  await page.check('#observer-debug');
  await page.click('#btn-reset');
  await expectText('state','Ruhig');
  await page.selectOption('#yard-target','car');
  await page.keyboard.down('w');
  await page.click('#btn-play');
  await expectText('heard','Fahrzeug');
  await expectText('target','Auto sichtbar');
  await expectText('target','Auto zuletzt');
  await page.keyboard.up('w');
  await page.evaluate(()=>window.playground.setRunning(false));
  await scenario.selectOption('interaction');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===12);
  assert.equal(await page.locator('#observer-state').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Perception: cover, noise, expiry, blast, debug, reset, car memory and scene change OK');
} finally {await browser.close();}
