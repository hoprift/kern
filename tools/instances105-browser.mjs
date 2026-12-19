import {chromium} from '../../shooter/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

const browser=await chromium.launch({
  executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--enable-gpu','--use-angle=d3d11'],
});
try{
  const page=await browser.newPage({viewport:{width:1360,height:840}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
  const timeout=setTimeout(()=>void page.close(),60000);
  timeout.unref();
  await page.goto('http://127.0.0.1:5173/?scene=sandbox');
  const select=async(mode,count)=>{
    await page.selectOption('#scene-settings select:has(option[value="wall"])',mode);
    await page.waitForFunction(n=>window.playground.scene?.engine.raw.entity_count===n,count);
  };
  await select('load',1001);
  console.log('Load ready');
  const add=page.getByRole('button',{name:'Kugelregen (+50)'});
  const remove=page.getByRole('button',{name:/Kugeln entfernen/});
  assert.ok(await remove.isDisabled());
  await page.evaluate(()=>{window.original=window.playground.scene.boxes.instanceMatrix;});
  await add.click();
  await add.click();
  await remove.click();
  console.log('Buttons checked');
  const result=await page.evaluate(async()=>{
    const app=window.playground,s=app.scene;
    const check=(condition,label)=>{if(!condition)throw Error(label);};
    const verify=async()=>{
      await app.measure(3);
      const snap=s.engine.syncMatrices();
      let count=0;
      for(let i=0;i<snap.count;i++){
        const id=snap.ids[i],slot=s.slots.get(id);
        if(!slot)continue;
        const {mesh,index}=slot;
        check(index<mesh.count&&s.slots.pick({object:mesh,instanceId:index})===id,'reverse mapping');
        for(let j=0;j<16;j++)check(mesh.instanceMatrix.array[index*16+j]===snap.data[i*16+j],'matrix');
        count++;
      }
      check(count===s.spheres.count+s.boxes.count&&count===snap.count-1,'entity count');
      for(const b of s.batches)check(b.grid.nearCount+b.grid.farCount<=b.source.count,'stale LOD');
      check(s.boxes.instanceMatrix===window.original,'unrelated buffer replaced');
    };
    await verify();
    const buffer=s.spheres.instanceMatrix;
    check(s.spheres.count===850,'oldest batch removed');
    const point=app.viewport.camera.position.clone();
    const rect=app.viewport.renderer.domElement.getBoundingClientRect();
    const index=800;
    point.fromArray(buffer.array,index*16+12).project(app.viewport.camera);
    s.tool='inspect';
    const hit=s.pick(rect.left+(1+point.x)*rect.width/2,rect.top+(1-point.y)*rect.height/2);
    check(hit===s.sandbox.entities.at(-1).id,'raycast after slot move');
    for(let i=0;i<40;i++){
      s.changeRain(true);
      s.changeRain(false);
      if(i%10===9)await verify();
    }
    check(buffer===s.spheres.instanceMatrix,'unexpected resize');
    for(let i=0;i<9;i++)s.changeRain(true);
    await verify();
    check(buffer!==s.spheres.instanceMatrix,'capacity did not grow');
    const capacity=s.spheres.instanceMatrix.count;
    for(let i=0;i<10;i++)s.changeRain(false);
    await verify();
    check(s.spheres.count===800&&s.spheres.instanceMatrix.count===capacity,'capacity not retained');
    delete window.original;
    return {capacity,count:s.engine.raw.entity_count};
  });
  assert.equal(result.count,1001);
  console.log('Buffer growth checked');
  assert.ok(await remove.isDisabled());
  await page.selectOption('#load-mode','rest');
  await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===1000);
  await page.evaluate(async()=>{
    const app=window.playground,s=app.scene;
    if(s.batches.length!==1)throw Error('Empty group on initial setup');
    for(let i=0;i<2;i++){
      s.changeRain(true);
      await app.measure(2);
      if(s.batches.length!==2||s.spheres.count!==50)throw Error('Missing rain batch');
      s.changeRain(false);
      await app.measure(2);
      if(s.spheres.count!==0||s.batches[1].near.count+s.batches[1].far.count)throw Error('Stale rain');
    }
    app.reset();
    await app.measure(2);
    if(s.batches.length!==1)throw Error('Empty group after reset');
  });
  await select('wall',241);
  const pieces=await page.evaluate(async()=>{
    const app=window.playground,s=app.scene;
    const before=s.sandbox.entities.filter(e=>e.material).map(e=>e.id);
    const mesh=s.debris.meshes.wood,buffer=mesh.instanceMatrix;
    s.engine.raw.radial_impulse(0,1.8,0,5,220);
    s.engine.raw.step();
    await app.measure(4);
    if(before.some(id=>s.slots.get(id))||mesh.instanceMatrix!==buffer)throw Error('fracture allocation');
    const ids=s.sandbox.entities.filter(e=>e.fragment).map(e=>e.id);
    for(const id of ids){
      const slot=s.slots.get(id);
      if(slot.mesh!==mesh||s.slots.pick({object:mesh,instanceId:slot.index})!==id)throw Error('fragment selection');
    }
    app.reset();
    await app.measure(3);
    if(mesh.count!==16||ids.some(id=>s.slots.get(id)))throw Error('stale debris after reset');
    return ids.length;
  });
  assert.equal(pieces,128);
  assert.deepEqual(errors,[]);
  console.log({result,pieces});
}finally{await browser.close();}
