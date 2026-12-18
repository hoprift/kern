import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

export async function checkMaterials(page,dir,mode) {
  const ready = () => page.waitForFunction(() => window.playground?.scene != null);
  const rows = [];
  if (mode === 'dev') {
    await page.click('#preferences');
    await page.selectOption('#graphics-quality','low');
    assert.ok(await page.isDisabled('#graphics-reflections'));
    await page.selectOption('#graphics-quality','high');
    await page.uncheck('#graphics-reflections');
    await page.getByLabel('Wetter').selectOption('rain');
    await page.waitForFunction(() => {
      const s = window.playground.viewport.surfaces;
      return s.reflection.value === 0 && s.wetness.value > .1 && s.wetness.value < 1;
    });
    await page.check('#graphics-reflections');
    await page.getByLabel('Wetter').selectOption('clear');
    await page.waitForFunction(() => window.playground.viewport.surfaces.wetness.value < .05);
    await page.keyboard.press('Escape');
    for (const key of ['metal','wet_asphalt','grass','ice','sand','wood','asphalt']) {
      await page.selectOption('#track-material',key);
      await ready();
      await page.evaluate(() => window.playground.measure(3));
    }
    await page.selectOption('#scene-select','forma');
    await ready();
    await page.selectOption('#forma-map','kern-valley');
    await ready();
    const names = await page.evaluate(() => {
      const seen = new Set();
      window.playground.viewport.root.traverse(o => {
        if (o.material?.customProgramCacheKey?.().endsWith(':kern-surface-v1')) seen.add(o.material.name);
      });
      return [...seen];
    });
    console.log('Forma',names);
    assert.ok(names.includes('terrain_roads'));
    return names;
  }
  for (const daylight of [12,17.5]) for (const weather of ['clear','rain']) {
    await page.evaluate(settings => localStorage.setItem('kern.playground.v1', JSON.stringify(settings)),
      {version:1,daylight,weather,particles:false});
    await page.reload();
    await ready();
    const data = await page.evaluate(async () => {
      const pg = window.playground, v = pg.viewport, r = v.renderer;
      v.setCameraMode('orbit');
      v.controls.target.set(60,0,1);
      v.camera.position.set(65,3,-8);
      v.controls.update();
      await pg.measure(12);
      const frames = await pg.measure(30);
      const gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const s = v.surfaces, wet = s.wetness.value, power = s.reflection.value;
      const stats = [];
      if (ext) {
        const timings = [[],[],[]];
        for (let i=0;i<15;i++) {
          const queries = [];
          for (let j=0;j<3;j++) {
            const index = (i+j)%3;
            s.wetness.value = index ? 1 : 0;
            s.reflection.value = index === 2 ? power : 0;
            const q = gl.createQuery();
            gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
            for (let k=0;k<8;k++) v.render();
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            queries.push([q,index]);
          }
          s.wetness.value = wet;
          s.reflection.value = power;
          for (const [q,index] of queries) {
            while (!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) await new Promise(requestAnimationFrame);
            timings[index].push(gl.getQueryParameter(q,gl.QUERY_RESULT)/8e6);
            gl.deleteQuery(q);
          }
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('Disjoint GPU clock');
        }
        for (const times of timings) stats.push(times.sort((a,b)=>a-b)[7]);
      }
      v.render();
      const png = r.domElement.toDataURL().split(',')[1];
      const raw = pg.scene.engine.raw;
      raw.set_input(0,1,0);
      for (let i=0;i<180;i++) raw.step();
      return {png,wet,stats,p50:frames.frameMs.median,p95:frames.frameMs.p95,
        calls:r.info.render.calls,...r.info.memory,hash:raw.state_hash(),error:gl.getError()};
    });
    const {png,...row} = data;
    assert.equal(row.wet,Number(weather==='rain'));
    assert.equal(row.error,0);
    if (rows.length) assert.equal(row.hash,rows[0].hash);
    writeFileSync(dir+'/'+daylight+'-'+weather+'.png', Buffer.from(png,'base64'));
    rows.push({daylight,weather,...row});
    console.log(rows.at(-1));
  }
  return rows;
}
