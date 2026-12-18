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
  const clickBox=async(position=[.35,.76,3])=>{
    const [x,y]=await page.evaluate(position=>{
      const view=window.playground.viewport;
      const p=view.camera.position.clone().set(...position).project(view.camera);
      const rect=view.renderer.domElement.getBoundingClientRect();
      return [rect.left+(p.x+1)*rect.width/2,rect.top+(1-p.y)*rect.height/2];
    },position);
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
  await page.selectOption('#scene-settings select:first-of-type >> nth=0','stacks');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===14);
  await page.click('#btn-play');
  await page.waitForFunction(()=>document.querySelector('#stack-rest')?.textContent==='14 / 14');
  await page.click('#btn-play');
  await page.screenshot({path:'.engine/physics86/stacks.png'});
  await clickBox([-4,4.2,-2]);
  await page.evaluate(()=>window.playground.step());
  await page.waitForFunction(()=>document.querySelector('#stack-rest')?.textContent==='10 / 14');
  await page.click('#btn-reset');
  await page.waitForFunction(()=>document.querySelector('#stack-rest')?.textContent==='0 / 14');
  console.log('Stack sleep, selective wake and reset OK');
  await page.selectOption('#scene-settings select:first-of-type >> nth=0','yard');
  await page.waitForFunction(()=>window.playground.scene?.sandbox.actor);
  for (const target of ['foot','car']) {
    await page.selectOption('#yard-target',target);
    await page.click('#btn-reset');
    await page.keyboard.down('Shift');
    await page.keyboard.down('w');
    await page.click('#btn-play');
    await page.waitForFunction(t=>{
      const {sandbox,engine}=window.playground.scene;
      const id=sandbox.entities[t==='foot'?1:4].id;
      return engine.raw.entity_info(id)[12]<-1;
    },target);
    await page.click('#btn-play');
    await page.keyboard.up('w');
    await page.keyboard.up('Shift');
    const idleZ=await page.evaluate(t=>{
      const {sandbox,engine}=window.playground.scene;
      return engine.raw.entity_info(t==='foot'?sandbox.car:sandbox.actor)[2];
    },target);
    assert.equal(idleZ,target==='foot'?8:6);
  }
  console.log('Yard controller switch, sprint and vehicle push OK');
  await page.locator('#scene-settings select').filter({has:page.locator('option[value="fracture"]')}).selectOption('fracture');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===17);
  const intact=await hash();
  await page.selectOption('#impulse-tool','radial');
  await page.evaluate(()=>window.playground.measure(3));
  await clickBox([-3.6,1.9,1]);
  await page.evaluate(()=>window.playground.step());
  await page.waitForFunction(()=>document.querySelector('#break-result')?.textContent.includes('Glas'));
  await page.click('#btn-reset');
  assert.equal(await hash(),intact);
  assert.match(await page.innerText('#break-result'),/^0 zerstört/);
  await page.selectOption('#yard-target','car');
  await page.keyboard.down('w');
  await page.click('#btn-play');
  await page.waitForFunction(()=>document.querySelector('#break-result')?.textContent.includes('Holz'));
  await page.keyboard.up('w');
  await page.click('#btn-play');
  await page.click('#btn-reset');
  assert.equal(await hash(),intact);
  console.log('Glass, wood, radial impulse, vehicle and fracture reset OK');
  assert.deepEqual(errors,[]);
  console.log('Selection, torque, radial impulse, reset and scenario change OK');
} finally { await browser.close(); }
