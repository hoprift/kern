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
  const tiles=new Set();
  page.on('request',r=>{if(r.url().includes('/terrain/chunks/'))tiles.add(r.url());});
  const started=Date.now();
  await page.goto('http://127.0.0.1:5173/?scene=explore');
  await page.waitForFunction(()=>window.playground?.scene && parseInt(document.querySelector('#stream-count')?.textContent)>0);
  const firstMs=Date.now()-started;
  const hash=()=>page.evaluate(()=>window.playground.scene.engine.raw.state_hash());
  const initial=await hash();
  await page.check('#stream-debug');
  assert.ok(await page.isVisible('#stream-map'));
  async function visit(x,z){
    const sample=await page.evaluate(async ([x,z])=>{
      const {viewport:v,measure}=window.playground;
      v.setCameraMode('orbit');
      v.camera.position.set(x,50,z);
      v.controls.target.set(x*.85,0,z-20);
      v.controls.update();
      await measure(16);
      const {frameMs}=await measure(45);
      const value=id=>document.querySelector('#stream-'+id).textContent;
      return {x,z,frameMs,active:parseInt(value('count')),resident:parseInt(value('state')),size:value('size')};
    },[x,z]);
    assert.ok(sample.active>0 && sample.active<=sample.resident && sample.resident<64,JSON.stringify(sample));
    assert.equal(await hash(),initial);
    return {...sample,files:tiles.size};
  }
  async function walk(x){
    return page.evaluate(async x=>{
      const {viewport:v,scene,measure}=window.playground;
      const r=scene.engine.raw;
      v.setCameraMode('orbit');
      for(const z of [-190,0,180]){
        v.camera.position.set(x,50,z);
        v.controls.target.set(x*.85,0,z-20);
        v.controls.update();
        r.set_input(.25,1,0);
        for(let i=0;i<r.tick_rate;i++)r.step();
        await measure(8);
      }
      return r.state_hash();
    },x);
  }
  const center=await visit(0,6);
  assert.ok(center.files<64 && center.files>=center.active);
  const edge=await visit(220,210);
  assert.ok(edge.files>center.files && edge.resident<center.resident);
  const opposite=await visit(-210,-210);
  const back=await visit(0,6);
  assert.equal(back.active,center.active);
  const slider=page.locator('#stream-detail input');
  await slider.focus();
  await slider.press('Home');
  const low=await visit(0,6);
  assert.ok(parseFloat(low.size)<parseFloat(back.size));
  await page.uncheck('#stream-debug');
  assert.ok(await page.isHidden('#stream-map'));
  const end=await walk(210);
  assert.notEqual(end,initial);
  await page.evaluate(()=>window.playground.loadScene('forma'));
  await page.selectOption('#forma-map','kern-valley');
  await page.waitForFunction(()=>parseInt(document.querySelector('#stream-count')?.textContent)>0);
  await page.evaluate(()=>window.playground.loadScene('explore'));
  await page.waitForFunction(()=>window.playground.scene?.replayMeta?.().scene==='explore');
  assert.equal(await hash(),initial);
  assert.equal(await walk(-210),end);
  assert.equal(await page.locator('#stream-map').count(),1);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({version:browser.version(),firstMs,center,edge,opposite,back,low}));
} finally {await browser.close();}
