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
  await page.goto('http://127.0.0.1:5173/?scene=sandbox');
  const scenario=page.locator('#scene-settings select').filter({has:page.locator('option[value="wall"]')});
  await scenario.selectOption('wall');
  const waitCount=n=>page.waitForFunction(count=>window.playground.scene?.engine.raw.entity_count===count,n);
  await waitCount(241);
  console.log(browser.version(),await page.evaluate(()=>{
    const gl=window.playground.viewport.renderer.getContext();
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return [ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),gl.drawingBufferWidth,gl.drawingBufferHeight];
  }));
  const measure=async label=>{
    const data=await page.evaluate(async frames=>{
      const app=window.playground;
      app.setRunning(true);
      const stats=await app.measure(frames);
      app.setRunning(false);
      return stats;
    },label==='moving-5000'?720:180);
    console.log(label,JSON.stringify({frames:data.frames,fps:data.fps,frame:data.frameMs,sim95:data.simMs.p95,transfer95:data.transferMs.p95,apply95:data.applyMs.p95}));
  };
  await page.click('#btn-play');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>window.playground.scene.engine.raw.tick>=60);
  await measure('wall');
  await page.keyboard.up('w');
  assert.match(await page.innerText('#break-result'),/Holz/);
  await page.click('#btn-reset');
  await waitCount(241);
  await scenario.selectOption('load');
  await waitCount(1001);
  for(const n of [100,500,1000,5000]) {
    await page.selectOption('#load-count',String(n));
    await waitCount(n+1);
    await page.evaluate(()=>window.playground.measure(5));
    await measure('moving-'+n);
  }
  await page.selectOption('#load-mode','rest');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.tick===0);
  await page.evaluate(()=>window.playground.setRunning(true));
  await page.waitForFunction(()=>window.playground.scene?.frozen);
  await page.evaluate(()=>window.playground.setRunning(false));
  assert.match(await page.innerText('#perf'),/Aktiv/);
  assert.equal(await page.evaluate(()=>window.playground.scene.engine.raw.sleeping_count()),5000);
  const point=await page.evaluate(()=>{
    const v=window.playground.viewport;
    const rect=v.renderer.domElement.getBoundingClientRect();
    const p=v.camera.position.clone().set(0,1,0).project(v.camera);
    return [rect.left+(p.x+1)*rect.width/2,rect.top+(1-p.y)*rect.height/2];
  });
  await page.mouse.click(...point);
  await page.evaluate(()=>window.playground.step());
  await page.waitForFunction(()=>!window.playground.scene.frozen && window.playground.scene.engine.raw.sleeping_count()<5000);
  await page.selectOption('#load-mode','contacts');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.tick===0);
  await page.evaluate(()=>window.playground.step());
  assert.ok(await page.evaluate(()=>window.playground.scene.engine.raw.pair_candidates>10000));
  assert.deepEqual(errors,[]);
  console.log('Wall, load controls, HUD, sleep, wake and dense contacts OK');
} finally {await browser.close();}
