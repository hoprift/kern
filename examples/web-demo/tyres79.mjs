import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

export async function checkTyres(page,dir,mode) {
  const rows = [];
  for (const course of ['split','ramp']) for (const weather of ['clear','rain']) {
    await page.evaluate(weather => localStorage.setItem('kern.playground.v1', JSON.stringify({version:1,weather})),weather);
    await page.reload();
    await page.waitForFunction(() => window.playground?.scene != null);
    await page.selectOption('#wheel-course',course);
    await page.waitForFunction(() => window.playground?.scene != null);
    const data = await page.evaluate(async course => {
      const pg = window.playground, scene = pg.scene, raw = scene.engine.raw, v = pg.viewport;
      const tracks = v.root.getObjectByName('tyre-tracks'), spray = v.root.getObjectByName('tyre-spray');
      const count = obj => obj.geometry.drawRange.count;
      const r = v.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      v.setCameraMode('orbit');
      v.controls.target.set(60,0,9);
      v.camera.position.set(65,6,-3);
      v.controls.update();
      const step = () => {
        raw.step();
        scene.apply(scene.transfer());
        scene.frame(1/raw.tick_rate);
      };
      raw.set_input(0,1,0);
      for(let i=0;i<60;i++) step();
      await pg.measure(8);
      const positions = tracks.geometry.attributes.position;
      const segments = count(tracks)/6, particles = count(spray);
      const xs = Array.from({length:segments*4},(_,i)=>positions.getX(i));
      const water = Array.from({length:particles},(_,i)=>spray.geometry.attributes.color.getZ(i)>.5);
      v.render();
      const png = r.domElement.toDataURL().split(',')[1];
      const calls = r.info.render.calls;
      const samples = [[],[]];
      if (ext && (segments || particles)) for (let i=0;i<15;i++) {
        const queries = [];
        for (let j=0;j<2;j++) {
          const index=(i+j)%2;
          tracks.visible = !!index && !!segments;
          spray.visible = !!index && !!particles;
          const q = gl.createQuery();
          gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
          for (let k=0;k<8;k++) v.render();
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          queries.push([q,index]);
        }
        tracks.visible = !!segments;
        spray.visible = !!particles;
        for (const [q,index] of queries) {
          while (!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) await new Promise(requestAnimationFrame);
          samples[index].push(gl.getQueryParameter(q,gl.QUERY_RESULT)/8e6);
          gl.deleteQuery(q);
        }
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('Disjoint GPU clock');
      }
      const gpu = samples.map(values=>values.sort((a,b)=>a-b)[7]);
      const firstHash = raw.state_hash();
      let flight = 0;
      if (course === 'split') raw.set_input(1,1,1);
      for(let i=0;i<160;i++) {
        const before = count(tracks);
        step();
        const wheels = new Float32Array(pg.memory.buffer,raw.wheels_ptr(),18);
        if (![7,10,13,16].some(k=>wheels[k]>0)) {
          flight++;
          if (count(tracks)>before) throw Error('airborne marks');
        }
      }
      const finalHash = raw.state_hash(), end = count(tracks)/6;
      if (course==='split') {
        const capacity = positions.count/4;
        for(let i=0;i<220;i++) step();
        if (count(tracks)!==capacity*6 || capacity!==1024 || count(spray)>512)
          throw Error('bounded buffers: '+count(tracks)/6);
        const p = scene.cameraTarget().position;
        raw.reset_vehicle(scene.vehicleId,p.x+20,p.y,p.z,0);
        step();
        if (count(tracks)+count(spray)) throw Error('teleport');
        raw.set_input(0,1,0);
        for (let i=0;i<60;i++) step();
      }
      scene.reset();
      if (count(tracks)+count(spray)) throw Error('reset');
      return {firstHash,finalHash,flight,end,segments,particles,water:water.filter(Boolean).length,
        grassOnly:xs.every(x=>x<60),gpu,calls,png,error:gl.getError()};
    },course);
    const {png,...row} = data;
    console.log(course,weather,row);
    writeFileSync(dir+'/'+mode+'-'+course+'-'+weather+'.png', Buffer.from(png,'base64'));
    assert.equal(row.error,0);
    if (course==='split') {
      assert.ok(row.segments>0 && row.grassOnly && row.end>row.segments);
      assert.ok(row.particles>0);
    } else assert.ok(row.flight>0);
    assert.equal(row.water,weather==='rain'?row.particles:0);
    if (weather==='rain') {
      assert.equal(rows.at(-1).firstHash,row.firstHash);
      assert.equal(rows.at(-1).finalHash,row.finalHash);
    }
    rows.push({course,weather,...row});
  }
  if (mode==='tyres-dev') {
    await page.click('#preferences');
    await page.getByLabel('Reifenspuren').uncheck();
    await page.getByLabel('Partikel').uncheck();
    await page.keyboard.press('Escape');
    await page.selectOption('#wheel-course','split');
    await page.waitForFunction(() => window.playground?.scene != null);
    await page.evaluate(() => {
      const {scene,viewport} = window.playground;
      scene.engine.raw.set_input(0,1,0);
      for (let i=0;i<90;i++) {
        scene.engine.raw.step();
        scene.apply(scene.transfer());
        scene.frame(1/60);
      }
      for (const name of ['tyre-tracks','tyre-spray'])
        if (viewport.root.getObjectByName(name).visible) throw Error(name+' still visible');
    });
  }
  return rows;
}
