import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from '../../shooter/node_modules/playwright/index.mjs';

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
  await page.waitForFunction(()=>window.playground?.scene?.engine.raw.entity_count===12);
  await page.evaluate(()=>window.playground.measure(3));
  const hash=()=>page.evaluate(()=>window.playground.scene.engine.raw.state_hash());
  const initial=await hash();
  const clickBox=async()=>{
    const [x,y]=await page.evaluate(()=>{
      const view=window.playground.viewport;
      const p=view.camera.position.clone().set(.35,.76,3).project(view.camera);
      const rect=view.renderer.domElement.getBoundingClientRect();
      return [rect.left+(p.x+1)*rect.width/2,rect.top+(1-p.y)*rect.height/2];
    });
    await page.mouse.click(x,y);
  };
  await page.selectOption('#impulse-tool','inspect');
  await clickBox();
  assert.equal(await hash(),initial);
  await page.selectOption('#impulse-tool','push');
  await clickBox();
  assert.match(await page.innerText('#impulse-result'),/Körper 7/);
  assert.notEqual(await hash(),initial);
  assert.ok(await page.evaluate(()=>Math.abs(window.playground.scene.engine.raw.entity_info(7)[14])>.01));
  await page.click('#btn-reset');
  assert.equal(await hash(),initial);
  await page.selectOption('#impulse-tool','radial');
  await clickBox();
  console.log(await page.innerText('#impulse-result'));
  assert.match(await page.innerText('#impulse-result'),/^[2-9] Körper/);
  mkdirSync('.engine/physics86',{recursive:true});
  await page.screenshot({path:'.engine/physics86/parcours.png'});
  await page.click('#btn-play');
  await page.waitForFunction(()=>window.playground.scene.engine.raw.tick>=90);
  await page.click('#btn-play');
  await page.click('#btn-reset');
  assert.equal(await hash(),initial);
  await page.selectOption('#scene-settings select:first-of-type >> nth=0','materials');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===4);
  assert.deepEqual(errors,[]);
  console.log('Selection, torque, radial impulse, reset and scenario change OK');
} finally { await browser.close(); }
