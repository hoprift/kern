import {chromium} from '../../shooter/node_modules/playwright/index.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {cpus,release} from 'node:os';
import assert from 'node:assert/strict';

const browser=await chromium.launch({
  executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--enable-gpu','--use-angle=d3d11'],
});
try{
  const page=await browser.newPage({viewport:{width:1600,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/?scene=sandbox');
  await page.selectOption('#scene-settings select:has(option[value="wall"])','load');
  await page.selectOption('#load-count','5000');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5001);
  const env=await page.evaluate(()=>{
    const {scene,viewport}=window.playground;
    for(let i=0;i<31;i++)scene.engine.raw.step();
    const gl=viewport.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      size:[gl.drawingBufferWidth,gl.drawingBufferHeight],hash:scene.engine.raw.state_hash()};
  });
  const rows=[];
  await page.click('#profiler summary');
  for(const [pose,eye] of [['close',[15,9,21]],['overview',[0,105,124]]]){
    await page.evaluate(async eye=>{
      const {viewport:v,measure}=window.playground;
      v.setCameraMode('orbit');
      v.camera.position.fromArray(eye);
      v.controls.target.set(0,0,0);
      v.controls.update();
      await measure(10);
    },eye);
    for(const mode of ['full','cull','auto']){
      await page.selectOption('#load-detail',mode);
      await page.evaluate(async()=>{
        await window.playground.measure(12);
        document.getElementById('profile-clear').click();
        await window.playground.measure(65);
        document.getElementById('profile-pause').click();
      });
      const download=page.waitForEvent('download');
      await page.evaluate(()=>document.getElementById('profile-save').click());
      const profile=JSON.parse(readFileSync(await (await download).path(),'utf8'));
      await page.evaluate(()=>document.getElementById('profile-pause').click());
      const stats=await page.evaluate(mode=>{
        const {viewport:v,scene:s}=window.playground;
        v.render();
        const gl=v.renderer.getContext();
        const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
        gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        if(mode==='full')window.reference=pixels;
        let error=0;
        for(let i=0;i<pixels.length;i++)error+=Math.abs(pixels[i]-window.reference[i]);
        let drawn=0,far=0,rejected=0;
        for(const b of s.batches){
          if(mode==='full'){drawn+=b.source.count;continue;}
          rejected+=b.grid.rejectedCells;
          far+=b.grid.farCount;
          for(const [mesh,indices] of [[b.near,b.grid.near],[b.far,b.grid.far]]){
            drawn+=mesh.count;
            for(let i=0;i<mesh.count;i++)for(let j=0;j<16;j++){
              if(mesh.instanceMatrix.array[i*16+j]!==b.source.instanceMatrix.array[indices[i]*16+j])
                throw Error('Instance mismatch');
            }
          }
        }
        const rect=v.renderer.domElement.getBoundingClientRect();
        const point=v.camera.position.clone();
        let nearest=Infinity,px=0,py=0;
        for(let i=0;i<s.spheres.count;i++){
          point.fromArray(s.spheres.instanceMatrix.array,16*i+12).project(v.camera);
          const d=point.x**2+point.y**2;
          if(Math.abs(point.z)<1&&d<nearest){nearest=d;px=point.x;py=point.y;}
        }
        s.tool='inspect';
        const hit=s.pick(rect.left+(1+px)*rect.width/2,rect.top+(1-py)*rect.height/2);
        return {hash:s.engine.raw.state_hash(),drawn,far,rejected,hit,
          meanRgbError:error/(pixels.length*.75),triangles:v.renderer.info.render.triangles,calls:v.renderer.info.render.calls};
      },mode);
      assert.equal(stats.hash,env.hash);
      const row={pose,mode,...stats,gpu:profile.gpu.n?profile.gpu:null,apply:profile.apply};
      rows.push(row);
      console.log(pose,mode,stats.drawn,stats.far,stats.triangles,stats.calls,stats.meanRgbError,row.gpu?.median);
    }
    const [full,cull,auto]=rows.slice(-3);
    assert.equal(full.drawn,5000);
    assert.ok(full.hit>0);
    assert.equal(full.hit,auto.hit);
    assert.equal(cull.drawn,auto.drawn);
    assert.ok(auto.far>0&&auto.triangles<cull.triangles);
    if(pose==='close')assert.ok(cull.rejected>0&&cull.drawn<5000);
    assert.ok(cull.meanRgbError<.1&&auto.meanRgbError<3);
  }
  await page.selectOption('#load-mode','rest');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5000);
  await page.evaluate(async()=>{
    const app=window.playground;
    app.reset();
    await app.measure(3);
    if(app.scene.batches.length!==1||app.scene.batches[0].near.count===0)throw Error('Reset failed');
  });
  assert.deepEqual(errors,[]);
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify({browser:browser.version(),os:release(),
    cpu:cpus()[0].model.trim(),...env,rows},null,2)+'\n');
}finally{await browser.close();}
