import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

export async function checkLighting(page,dir) {
  const stable = await page.evaluate(async () => {
    const pg = window.playground, v = pg.viewport;
    await pg.loadScene('character');
    v.setCameraMode('orbit');
    v.controls.target.set(0,0,0);
    v.camera.position.set(0,8,18);
    await pg.measure(5);
    const start = v.sun.shadow.matrix.clone();
    for (let i=0;i<5;i++) {
      v.controls.target.x += .0005;
      v.camera.position.x += .0005;
      await pg.measure(2);
      if (Math.abs(start.elements[12]-v.sun.shadow.matrix.elements[12])>1e-7 ||
          Math.abs(start.elements[13]-v.sun.shadow.matrix.elements[13])>1e-7) return false;
    }
    return true;
  });
  assert.ok(stable,'sub-texel camera motion shifted the shadow map');
  await page.click('#preferences');
  await page.uncheck('#graphics-shadows');
  await page.check('#graphics-bloom');
  await page.selectOption('#graphics-quality','medium');
  assert.ok(await page.isDisabled('#graphics-bloom'));
  await page.selectOption('#graphics-quality','high');
  assert.ok(await page.isChecked('#graphics-bloom'));
  assert.equal(await page.evaluate(() => window.playground.viewport.sun.castShadow),false);
  await page.check('#graphics-shadows');
  for (const [weather,far] of [['mist',52],['rain',105],['clear',200]]) {
    await page.getByLabel('Wetter').selectOption(weather);
    await page.waitForFunction(d => Math.abs(window.playground.viewport.scene.fog.far-d)<2,far);
    const png = await page.evaluate(() => {
      const v = window.playground.viewport;
      v.render();
      return v.renderer.domElement.toDataURL().split(',')[1];
    });
    writeFileSync(dir+'/dev-'+weather+'.png',Buffer.from(png,'base64'));
  }
  await page.keyboard.press('Escape');
}

export async function measureEffects(page, dir, id, hash) {
  const report = {};
  for (const [name,shadows,bloom] of [['base',false,false],['shadow',true,false],['both',true,true]]) {
    const data = await page.evaluate(async ({shadows,bloom}) => {
      const pg = window.playground, v = pg.viewport, r = v.renderer;
      const gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      v.setQuality('high',shadows,bloom);
      await pg.measure(12);
      const frame = await pg.measure(30);
      const times = [];
      const pixel = new Uint8Array(4);
      const next = () => new Promise(resolve => requestAnimationFrame(resolve));
      const repeats = ext ? 12 : 1;
      for (let i=0;i<15;i++) {
        await next();
        const q = ext && gl.createQuery();
        if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
        const start = performance.now();
        for (let j=0;j<repeats;j++) v.render();
        if (q) {
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          while (!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) await next();
          if (!gl.getParameter(ext.GPU_DISJOINT_EXT))
            times.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6/repeats);
          gl.deleteQuery(q);
        } else {
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          times.push(performance.now()-start);
        }
      }
      v.render();
      times.sort((a,b) => a-b);
      return { hash:pg.scene.engine.raw.state_hash(), calls:r.info.render.calls,
        textures:r.info.memory.textures, mode:ext?'gpu':'readback', n:times.length,
        ms:times[Math.floor(times.length/2)], frame:frame.frameMs.median,
        error:gl.getError(), png:r.domElement.toDataURL().split(',')[1] };
    },{shadows,bloom});
    const {png,...stats} = data;
    assert.equal(stats.hash,hash);
    assert.ok(stats.n > 0);
    assert.equal(stats.error,0);
    writeFileSync(dir+'/'+id+'-'+name+'.png',Buffer.from(png,'base64'));
    report[name] = stats;
  }
  assert.equal(report.both.calls, report.shadow.calls+2);
  assert.ok(report.shadow.calls > report.base.calls);
  report.passes = await page.evaluate(async () => {
    const v = window.playground.viewport, r = v.renderer, gl = r.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return null;
    const shadow = r.shadowMap.render, render = r.render;
    const queries = [], samples = { shadow: [], bloom: [] };
    const next = () => new Promise(resolve => requestAnimationFrame(resolve));
    function begin(key) {
      const q = gl.createQuery();
      queries.push([key,q]);
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
    }
    // Measure shadow submission and both full-screen passes without nesting timers.
    r.shadowMap.render = function(...args) {
      if (r.getRenderTarget() === null || args[0].length === 0) return shadow.apply(this,args);
      begin('shadow');
      try { return shadow.apply(this,args); }
      finally { gl.endQuery(ext.TIME_ELAPSED_EXT); }
    };
    r.render = function(object,camera) {
      if (!object.isMesh) return render.call(this,object,camera);
      if (r.getRenderTarget()) begin('bloom');
      render.call(this,object,camera);
      if (!r.getRenderTarget()) gl.endQuery(ext.TIME_ELAPSED_EXT);
    };
    try {
      for (let i=0;i<30;i++) v.render();
    } finally {
      r.render = render;
      r.shadowMap.render = shadow;
    }
    for (const [key,q] of queries) {
      while (!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) await next();
      samples[key].push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
      gl.deleteQuery(q);
    }
    if (gl.getParameter(ext.GPU_DISJOINT_EXT) || gl.getError()) throw Error('Invalid GPU timing');
    return Object.fromEntries(Object.entries(samples).map(([key,values]) =>
      [key,{ n:values.length, median:values.sort((a,b)=>a-b)[15] }]));
  });
  if (report.passes) {
    assert.equal(report.passes.shadow.n,30);
    assert.equal(report.passes.bloom.n,30);
  }
  await page.evaluate(() => window.playground.viewport.setQuality('high',true,false));
  return report;
}
