import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SpatialInstances} from '../src/spatial-instances.ts';

const matrix=(x:number,y:number,z:number,sy=1)=>[1,0,0,0,0,sy,0,0,0,0,1,0,x,y,z,1];
const view=matrix(0,0,0);
const plane={normal:{x:1,y:0,z:0},constant:0};

test('conservative cells retain tangencies, nonuniform scale and hash collisions',()=>{
  const grid=new SpatialInstances(5);
  const x=[-12,-1,-2,2,12*65536-1];
  grid.rebuild(x.flatMap((v,i)=>matrix(v,0,-10,i===2?2:1)),5,1);
  grid.classify([plane],view,100,false);
  assert.deepEqual([...grid.near.slice(0,grid.nearCount)].sort(),[1,2,3,4]);
  grid.rebuild(matrix(-100,0,0),1,1);
  grid.classify([plane],view,100,false);
  assert.equal(grid.rejectedCells,1);
  assert.equal(grid.nearCount,0);
});
test('screen size hysteresis survives movement across cells and changes with zoom',()=>{
  const grid=new SpatialInstances(1);
  for(const [depth,far] of [[11,0],[13,1],[11,1],[9,0]]){
    grid.rebuild(matrix(0,0,-depth),1,1);
    grid.classify([],view,100,true);
    assert.equal(grid.farCount,far);
  }
  grid.classify([],view,50,true);
  assert.equal(grid.farCount,1);
  grid.classify([],view,100,false);
  assert.equal(grid.nearCount,1);
});
test('clustered classification agrees with individual sphere tests after camera changes',()=>{
  const grid=new SpatialInstances(600);
  const coords=Array.from({length:600},(_,i)=>[i%23-11,i%7-3,-i%47]);
  grid.rebuild(coords.flatMap(([x,y,z])=>matrix(x,y,z)),600,.5,4);
  for(const sign of [-1,1]){
    const planes=[{normal:{x:.6*sign,y:0,z:-.8},constant:-6},{normal:{x:0,y:1,z:0},constant:0}];
    grid.classify(planes,view,90,true);
    const actual=[...grid.near.slice(0,grid.nearCount),...grid.far.slice(0,grid.farCount)];
    const expected=coords.flatMap(([x,y,z],i)=>planes.every(({normal:n,constant:c})=>n.x*x+n.y*y+n.z*z+c>=-.5)?[i]:[]);
    assert.deepEqual(actual.sort((a,b)=>a-b),expected);
  }
  assert.throws(()=>grid.rebuild([],1,1),/LAYOUT/);
});
