import test from 'node:test';
import assert from 'node:assert/strict';
import { makeClips, editDuration, saveEdit, loadEdit } from '../src/replay-edit.ts';

const jump = {kind:'jump',start:0,first:60,last:90,end:150} as const;
const drift = {kind:'drift',start:300,first:360,last:420,end:480} as const;

test('edits merge overlapping intervals transitively without changing markers',()=>{
  const bridge={...jump,start:140,first:200,last:250,end:310};
  const source=[drift,bridge,jump];
  const clips=makeClips(source);
  assert.deepEqual(clips,[{...jump,last:420,end:480,enabled:true,speed:1}]);
  assert.equal(source[0],drift);
  assert.equal(jump.end,150);
  assert.equal(editDuration([],60),0);
});

test('selection, speed and ordering round trip separately from the replay',()=>{
  const original=makeClips([jump,drift]);
  const edit=makeClips([jump,drift]).reverse();
  edit[0].speed=.25;
  edit[1].enabled=false;
  assert.equal(editDuration(edit,60),12);
  assert.equal(editDuration(edit,120),6);
  assert.deepEqual(loadEdit(saveEdit(edit,'a'),'a',original),edit);
  assert.equal(editDuration(original,60),5.5);
});

test('edits reject mismatches, invalid ranges, duplicates and invalid playback settings',()=>{
  const clips=makeClips([jump,drift]);
  const file=saveEdit(clips,'a');
  assert.throws(()=>loadEdit(file,'b',clips));
  assert.throws(()=>loadEdit('{','a',clips));
  for (const change of [{speed:0},{speed:'1'},{start:-1},{end:999},{enabled:1},clips[1]]) {
    const data=JSON.parse(file);
    Object.assign(data.clips[0],change);
    assert.throws(()=>loadEdit(JSON.stringify(data),'a',clips));
  }
  assert.throws(()=>loadEdit(saveEdit([],'a'),'a',clips));
});
