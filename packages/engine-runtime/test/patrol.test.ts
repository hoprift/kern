import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadNodeRuntime} from '../../../tools/node-runtime.ts';
import {EngineBridge} from '../src/engine-bridge.ts';
import {buildSandbox} from '../src/physics.ts';
import {readPatrol} from '../src/patrol.ts';
import {readPerception} from '../src/perception.ts';
import {CHARACTER_ACTION} from '../src/character.ts';

const runtime=await loadNodeRuntime();
for(const hz of [60,120]) test('patrol: sound, search, radio, clean extraction and reset at '+hz+' Hz',()=>{
  const engine=new EngineBridge(runtime,0,hz);
  const raw=engine.raw;
  const state=()=>readPatrol(raw,runtime.memory)!;
  const move=(seconds:number,x=0,y=0,actions=0)=>{
    raw.set_input(x,y,actions);
    for(let i=0;i<Math.round(seconds*hz);i++) raw.step();
    return state();
  };
  function reset(){
    raw.reset();
    assert.equal(raw.sync_patrol(),0);
    return buildSandbox(raw,'stealth');
  }
  try {
    const {distraction}=reset();
    const initial=raw.state_hash();
    assert.equal(state().guards.length,3);
    raw.apply_impulse(distraction!,0,0,-12);
    const hearing=move(1);
    assert.deepEqual(hearing.guards.map(g=>g.task),['investigate','patrol','patrol']);
    assert.ok(hearing.guards.every(g=>!g.sender));
    assert.equal(move(2).guards[0].task,'search');
    assert.equal(move(1.4).guards[0].task,'return');
    const back=move(5);
    assert.ok(back.guards.every(g=>g.task==='patrol'));
    assert.equal(back.detected,false);

    const hashes=[];
    for(let replay=0;replay<2;replay++){
      reset();
      assert.equal(raw.state_hash(),initial);
      const alarm=move(.75,0,1,CHARACTER_ACTION.run);
      const [leader,...others]=alarm.guards;
      assert.equal(leader.task,'chase');
      assert.ok(alarm.detected);
      const eyes=readPerception(raw,runtime.memory);
      for(const helper of others) {
        assert.equal(helper.task,'assist');
        assert.equal(helper.sender,leader.id);
        assert.equal(eyes.find(o=>o.id===helper.id)!.target,0);
        assert.deepEqual([helper.x,helper.z],[leader.x,leader.z]);
      }
      hashes.push(raw.state_hash());
    }
    assert.equal(hashes[0],hashes[1]);

    reset();
    move(1);
    move(6,-1,0,CHARACTER_ACTION.crouch);
    move(12,0,1,CHARACTER_ACTION.crouch);
    const exit=move(6,1,0,CHARACTER_ACTION.crouch);
    assert.ok(exit.finished && !exit.detected);
    assert.equal(move(1,1,0).finished,true);
    reset();
    assert.equal(raw.state_hash(),initial);
  } finally {engine.dispose();}
});
