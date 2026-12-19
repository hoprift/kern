import {readFile} from 'node:fs/promises';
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
  const select=async(mode,count)=>{
    await scenario.selectOption(mode);
    await page.waitForFunction(n=>window.playground?.scene?.engine.raw.entity_count===n,count);
  };
  await select('load',1001);
  await page.selectOption('#load-count','5000');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5001);
  const info=await page.evaluate(()=>{
    const gl=window.playground.viewport.renderer.getContext();
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      size:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
  });
  const samples=await page.evaluate(async()=>{
    const app=window.playground,r=app.scene.engine.raw;
    for(let i=0;i<75;i++)r.step();
    await app.measure(40);
    const runs=[];
    for(let i=0;i<3;i++)runs.push(await app.measure(120));
    return {runs,hash:r.state_hash()};
  });
  // Outside the timed runs, verify every instance against a fresh export.
  const verified=await page.evaluate(()=>{
    const scene=window.playground.scene;
    const s=scene.engine.syncMatrices();
    let count=0;
    for(let i=0;i<s.count;i++){
      const slot=scene.slots.get(s.ids[i]);
      if(!slot?.mesh)continue;
      const data=slot.mesh.instanceMatrix.array;
      for(let j=0;j<16;j++){
        if(data[slot.index*16+j]!==s.data[i*s.stride+j])throw Error('Matrix mismatch at '+i);
      }
      count++;
    }
    return count;
  });
  assert.equal(verified,5000);
  await page.click('#profiler summary');
  await page.evaluate(async()=>{
    const app=window.playground;
    app.setRunning(true);
    await app.measure(180);
  });
  await page.click('#profile-pause');
  const download=page.waitForEvent('download');
  await page.click('#profile-save');
  const profile=JSON.parse(await readFile(await (await download).path(),'utf8'));
  assert.ok(profile.rows.length>100);
  await page.evaluate(()=>window.playground.setRunning(false));
  const memory=[];
  for(let i=0;i<4;i++){
    for(const [key,n] of [['terrain',0],['joints',8],['queries',12],['load',5001]])await select(key,n);
    memory.push(await page.evaluate(async()=>{
      const app=window.playground;
      await app.measure(5);
      const info=app.viewport.renderer.info;
      return {...info.memory,programs:info.programs.length,bytes:app.memory.buffer.byteLength};
    }));
  }
  assert.deepEqual(errors,[]);
  const last=profile.rows.at(-1);
  console.log(JSON.stringify({browser:browser.version(),...info,...samples,memory,verified,
    moving:{frame:profile.frame,gpu:profile.gpu,calls:last.calls,triangles:last.triangles}}));
} finally {await browser.close();}
