import {chromium} from '../../shooter/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

const browser=await chromium.launch({
  executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--enable-gpu','--use-angle=d3d11'],
});
try{
  const page=await browser.newPage({viewport:{width:1360,height:840}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/?scene=sandbox');
  const select=page.locator('#scene-settings select:has(option[value="wall"])');
  await select.selectOption('load');
  await page.selectOption('#load-count','5000');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5001);
  const hash=()=>page.evaluate(()=>window.playground.scene.engine.raw.state_hash());
  const before=await hash();
  const result=page.locator('#query-profile-result');
  await page.click('#query-sample');
  assert.match(await result.innerText(),/128 Rasterabfragen/);
  assert.equal(await hash(),before);
  const [indexed,scan,candidates,casts]=await page.evaluate(()=>[...window.playground.scene.engine.raw.query_stats()]);
  assert.equal(indexed,128);
  assert.equal(scan,0);
  assert.ok(candidates<128*5001&&casts>0);
  await page.getByRole('button',{name:'Kugelregen (+50)'}).click();
  assert.equal(await result.textContent(),'');
  await page.click('#query-sample');
  await page.getByRole('button',{name:/Kugeln entfernen/}).click();
  assert.equal(await result.textContent(),'');
  await page.click('#query-sample');
  await page.evaluate(()=>window.playground.reset());
  assert.equal(await result.textContent(),'');
  await select.selectOption('queries');
  await page.selectOption('#query-mode','overlap');
  await page.selectOption('#query-layers','2');
  await page.uncheck('#query-triggers');
  await select.selectOption('load');
  await page.click('#query-sample');
  assert.match(await result.innerText(),/128 Rasterabfragen/);
  assert.deepEqual(errors,[]);
  console.log('Abfrageprofil und Filter geprüft');
}finally{await browser.close();}
