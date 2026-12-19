import {test} from 'node:test';
import assert from 'node:assert/strict';
import {InstanceSlots} from '../src/instance-slots.ts';
import {SandboxRain} from '../src/sandbox-rain.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {buildSandbox} from '../src/physics.ts';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';

test('dense removal moves the last item in the same group and invalidates the old pick',()=>{
  const slots=new InstanceSlots<string>();
  for(const id of [1,2,3])slots.add(id,'a');
  slots.add(4,'b');
  assert.deepEqual(slots.remove(2),{mesh:'a',index:1,from:2});
  assert.equal(slots.get(3)?.index,1);
  assert.equal(slots.idAt('a',1),3);
  assert.equal(slots.idAt('a',2),0);
  assert.equal(slots.idAt('b',0),4);
  assert.equal(slots.remove(2),undefined);
  assert.throws(()=>slots.add(3,'b'),/INSTANCE_ID/);
  assert.throws(()=>slots.add(0,'a'),/INSTANCE_ID/);
  assert.equal(slots.add(2,'a'),2);
  slots.clear();
  assert.equal(slots.size,0);
  assert.equal(slots.idAt('a',0),0);
});

test('ten thousand mixed insertions and removals preserve the bijection',()=>{
  const slots=new InstanceSlots<number>();
  const live=new Map<number,number>();
  for(let i=1;i<=10000;i++){
    const group=i%7;
    slots.add(i,group);
    live.set(i,group);
    if(i>100&&i%3!==0){
      const id=i-100;
      slots.remove(id);
      live.delete(id);
    }
    if(i%500===0){
      assert.equal(slots.size,live.size);
      for(const [id,g] of live){
        const slot=slots.get(id)!;
        assert.equal(slot.mesh,g);
        assert.ok(slot.index<slots.count(g));
        assert.equal(slots.idAt(g,slot.index),id);
      }
    }
  }
});

test('rain batches remove only their own bodies, including across world resets',async()=>{
  const engine=new EngineBridge(await loadNodeRuntime(),0,60);
  try{
    const raw=engine.raw,rain=new SandboxRain();
    for(let i=0;i<2;i++){
      raw.reset();
      rain.reset();
      const scene=buildSandbox(raw,'wall');
      const original=scene.entities.map(e=>e.id);
      const first=rain.spawn(raw,scene),second=rain.spawn(raw,scene);
      assert.equal(raw.entity_count,341);
      assert.deepEqual(rain.remove(raw,scene),first);
      assert.ok(first.every(id=>!raw.entity_info(id).length));
      assert.ok(second.every(id=>raw.entity_info(id).length));
      assert.deepEqual(rain.remove(raw,scene),second);
      assert.deepEqual(rain.remove(raw,scene),[]);
      assert.equal(raw.entity_count,241);
      assert.deepEqual(scene.entities.map(e=>e.id),original);
      rain.spawn(raw,scene);
    }
  }finally{engine.dispose();}
});
