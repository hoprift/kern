import {chromium} from '../../shooter/node_modules/playwright/index.mjs';
import {memoryTrend} from './memory-trend.ts';
import {writeFileSync} from 'node:fs';
import {platform,release,cpus} from 'node:os';
import assert from 'node:assert/strict';

const cycles=Number(process.argv[2]??50);
assert.ok(Number.isInteger(cycles)&&cycles>=6,'At least six cycles required');
const browser=await chromium.launch({
  executablePath:process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--enable-gpu','--use-angle=d3d11'],
});
try {
  const page=await browser.newPage({viewport:{width:960,height:600}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const cdp=await page.context().newCDPSession(page);
  await page.goto('http://127.0.0.1:5173/?scene=sandbox');
  await page.waitForFunction(()=>window.playground?.scene);
  const environment=await page.evaluate(()=>{
    const gl=window.playground.viewport.renderer.getContext();
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      size:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
  });
  const switchTo=async(mode,count)=>{
    await page.evaluate(mode=>{
      const select=document.querySelector('#scene-settings option[value="wall"]').parentElement;
      select.value=mode;
      select.dispatchEvent(new Event('change'));
    },mode);
    await page.waitForFunction(n=>window.playground.scene?.engine.raw.entity_count===n,count);
    await page.evaluate(()=>window.playground.measure(2));
  };
  await switchTo('load',1001);
  await page.selectOption('#load-count','5000');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5001);
  const samples=[];
  async function sample(kind,i){
    await cdp.send('HeapProfiler.collectGarbage');
    const {usedSize}=await cdp.send('Runtime.getHeapUsage');
    const {nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
    const data=await page.evaluate(()=>{
      const {viewport:v,memory}=window.playground;
      const info=v.renderer.info;
      const materials=new Set();
      v.scene.traverse(o=>{
        if(o.material)for(const m of [o.material].flat())materials.add(m);
      });
      if(v.renderer.getContext().isContextLost())throw Error('WebGL context lost');
      return {wasm:memory.buffer.byteLength,...info.memory,programs:info.programs.length,materials:materials.size};
    });
    samples.push({kind,i,heap:usedSize,nodes,listeners:jsEventListeners,...data});
  }
  const route=[['terrain',0],['joints',8],['queries',12],['load',5001]];
  for(let i=-2;i<=cycles;i++){
    for(const [mode,count] of route)await switchTo(mode,count);
    if(i>=0)await sample('switch',i);
  }
  await switchTo('wall',241);
  for(let i=-2;i<=cycles;i++){
    await page.evaluate(async()=>{
      const app=window.playground;
      const previous=app.scene.boxes;
      let disposed=false;
      previous.addEventListener('dispose',()=>{disposed=true;});
      app.reset();
      if(previous===app.scene.boxes||!disposed)throw Error('Instance buffer not released on reset');
      await app.measure(3);
    });
    if(i>=0)await sample('reset',i);
  }
  assert.deepEqual(errors,[]);
  const trend=memoryTrend(samples);
  const report={browser:browser.version(),os:[platform(),release()],cpu:cpus()[0].model.trim(),...environment,cycles,route,trend,samples};
  if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n');
  console.table(trend);
  if(trend.some(row=>row.warn))process.exitCode=2;
} finally {await browser.close();}
