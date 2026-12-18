import { chromium } from '../../../shooter/node_modules/playwright/index.mjs';
import { preview } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';
import assert from 'node:assert/strict';

process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const mode = process.argv[2];
assert.ok(['before','after','dev','effects','materials','tyres','tyres-dev'].includes(mode));
const hardware = process.env.KERN_GPU === '1';
const dir = mode.startsWith('tyres') ? '../../.engine/renderer79' : mode === 'materials' ? '../../.engine/renderer78' :
  hardware ? '../../.engine/renderer77-gpu' : '../../.engine/renderer76';
mkdirSync(dir,{recursive:true});
const server = mode.endsWith('dev') ? null : await preview({preview:{host:'127.0.0.1',port:4176,strictPort:true}});
const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: hardware ? ['--enable-gpu','--use-angle=d3d11'] : ['--enable-unsafe-swiftshader','--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage({viewport:{width:1100,height:660}});
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.on('console', m => {
    if (m.type() === 'error' && /WebGLProgram|Shader Error/.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(() => {
    // Avoid SwiftShader MSAA resolve errors on readback.
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, opts, ...args) {
      return original.call(this,kind,kind==='webgl2'?{...opts,antialias:false}:opts,...args);
    };
  });
  const result = { browser:browser.version(), cpu:cpus()[0].model, node:process.version, scenes:{} };
  await page.goto('http://127.0.0.1:' + (server ? 4176 : 5173) + '/?scene=racing');
  await page.waitForFunction(() => window.playground?.scene != null);
  result.gpu = await page.evaluate(() => {
    const gl = window.playground.viewport.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  console.log(result.gpu);
  if (mode === 'materials' || mode === 'dev') {
    const { checkMaterials } = await import('./materials78.mjs');
    result.materials = await checkMaterials(page,dir,mode);
    await page.evaluate(() => localStorage.removeItem('kern.playground.v1'));
    await page.reload();
    await page.waitForFunction(() => window.playground?.scene != null);
  }
  for (const [id,eye,look] of [
    ['racing',[0,65,84],[0,0,0]], ['character',[0,18,23],[0,0,-6]], ['stress',[0,36,50],[0,0,0]],
  ]) {
    const data = await page.evaluate(async ({id,eye,look}) => {
      const pg = window.playground;
      await pg.loadScene(id);
      const v = pg.viewport, r = v.renderer;
      v.setCameraMode('orbit');
      v.controls.target.fromArray(look);
      v.camera.position.fromArray(eye);
      v.controls.update();
      await pg.measure(12);
      const sample = await pg.measure(30);
      v.render();
      const {calls,triangles} = r.info.render;
      return { hash:pg.scene.engine.raw.state_hash(), calls,triangles,memory:{...r.info.memory},
        size:[r.domElement.width,r.domElement.height],p50:sample.frameMs.median,p95:sample.frameMs.p95,
        cpu:sample.renderMs.median, png:r.domElement.toDataURL().split(',')[1] };
    },{id,eye,look});
    const {png,...stats} = data;
    if (mode === 'effects') {
      if (hardware) {
        const baseline = JSON.parse(readFileSync(dir+'/before.json','utf8'));
        assert.equal(result.gpu,baseline.gpu);
        assert.equal(stats.hash,baseline.scenes[id].hash);
        assert.deepEqual(stats.size,baseline.scenes[id].size);
      }
      const {measureEffects} = await import('./lighting77.mjs');
      stats.effects = await measureEffects(page,dir,id,stats.hash);
    }
    assert.ok(png.length>5000);
    writeFileSync(dir+'/'+mode+'-'+id+'.png',Buffer.from(png,'base64'));
    if (mode === 'after') {
      const before = JSON.parse(readFileSync(dir+'/before.json','utf8')).scenes[id];
      assert.equal(stats.hash,before.hash);
      assert.ok(id === 'stress' ? stats.calls <= before.calls : stats.calls < before.calls);
      assert.deepEqual(stats.size,before.size);
      stats.diff = await page.evaluate(async pair => {
        const pixels = await Promise.all(pair.map(async data => {
          const image = new Image();
          image.src = 'data:image/png;base64,'+data;
          await image.decode();
          const c = new OffscreenCanvas(image.width,image.height).getContext('2d');
          c.drawImage(image,0,0);
          return c.getImageData(0,0,image.width,image.height).data;
        }));
        let sum = 0;
        for(let i=0;i<pixels[0].length;i++) sum += Math.abs(pixels[0][i]-pixels[1][i]);
        return sum / (pixels[0].length * .75);
      },[png,readFileSync(dir+'/before-'+id+'.png').toString('base64')]);
      assert.ok(stats.diff < 2, id+' image deviation '+stats.diff);
    }
    result.scenes[id] = stats;
    console.log(id,stats);
  }
  if (mode === 'dev') {
    await page.click('#preferences');
    for (const [level,size] of [['low',0],['medium',1024],['ultra',4096],['high',2048]]) {
      await page.selectOption('#graphics-quality',level);
      const state = await page.evaluate(() => {
        const v = window.playground.viewport;
        v.render();
        return [v.renderer.getPixelRatio(),v.sun.shadow.map?.width ?? 0];
      });
      assert.deepEqual(state,[size ? 1 : .75,size]);
    }
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:1250,height:720});
    await page.waitForFunction(() => {
      const {renderer,camera} = window.playground.viewport;
      const {width,height} = renderer.domElement;
      return width !== 800 && camera.aspect === width/height;
    });
    const checks = await page.evaluate(async () => {
      const pg = window.playground, v = pg.viewport;
      const count = async (z,target) => {
        v.controls.target.set(0,0,target);
        v.camera.position.set(0,35,z);
        v.controls.update();
        await pg.measure(3);
        return v.root.children.filter(o => o.isInstancedMesh).map(o => o.count);
      };
      const path = [];
      for (let z=45;z<=180;z+=15) path.push(await count(z,0));
      const near = path[0], far = path.at(-1), away = await count(180,380);
      const hash = pg.scene.engine.raw.state_hash();
      const resources = [];
      for (let i=0;i<3;i++) {
        for (const id of ['racing','character','stress']) {
          await pg.loadScene(id);
          await pg.measure(3);
        }
        resources.push({...v.renderer.info.memory});
      }
      return {near,far,away,hash,resources,path};
    });
    console.log(checks);
    assert.ok(checks.near[0]>0 && checks.far[1]>0);
    assert.deepEqual(checks.away,[0,0]);
    assert.equal(checks.hash,result.scenes.stress.hash);
    assert.deepEqual(checks.resources[2],checks.resources[1]);
    result.cameraRun = checks;
    const {checkLighting} = await import('./lighting77.mjs');
    await checkLighting(page,dir);
    await page.click('#preferences');
    await page.selectOption('#graphics-quality','low');
    await page.reload();
    await page.waitForFunction(() => window.playground?.scene != null);
    assert.equal(await page.evaluate(() => window.playground.viewport.renderer.getPixelRatio()),.75);
    assert.equal(await page.evaluate(() => {
      const v = window.playground.viewport;
      window.dispatchEvent(new PageTransitionEvent('pagehide'));
      v.dispose();
      return v.renderer.domElement.isConnected;
    }),false);
  }
  if (mode.startsWith('tyres')) {
    const {checkTyres} = await import('./tyres79.mjs');
    result.tyres = await checkTyres(page,dir,mode);
  }
  assert.deepEqual(errors,[]);
  writeFileSync(dir+'/'+mode+'.json',JSON.stringify(result,null,2));
} finally {
  await browser.close();
  await server?.close();
}
