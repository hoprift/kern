import * as T from 'three';
import {disposeObject} from '@kern/renderer-three';
import type {EngineBridge} from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import {SpatialQueries,queryRing} from '../../../../packages/engine-runtime/src/queries.ts';
import {button,el,section} from '../ui.ts';
import type {SceneContext} from './types.ts';

/** Explicit one-shot diagnostic. Do not query or render stale results on later ticks. */
export function queryProfile(ctx:SceneContext,raw:EngineBridge['raw']){
  const batch=new SpatialQueries();
  const requests=queryRing(128);
  const overlay=new T.Group();
  ctx.viewport.root.add(overlay);
  const output=el('p',{id:'query-profile-result'});
  let tick:number|undefined;
  function clear(){
    tick=undefined;
    disposeObject(overlay);
    overlay.clear();
    output.textContent='';
  }
  function measure(){
    clear();
    const start=performance.now();
    const results=batch.run(raw,ctx.runtime.memory,requests);
    const ms=performance.now()-start;
    const [indexed,scanned,candidates,casts]=raw.query_stats();
    const paths:number[]=[],normals:number[]=[],points:number[]=[];
    for(const [i,q] of requests.entries()){
      if(q.direction&&q.range){
        const [x,y,z]=q.origin,[dx,dy,dz]=q.direction;
        paths.push(x,y,z,x+dx*q.range,y+dy*q.range,z+dz*q.range);
      }
      for(const hit of results[i]){
        const [x,y,z]=hit.point,[nx,ny,nz]=hit.normal;
        points.push(x,y,z);
        normals.push(x,y,z,x+nx*.65,y+ny*.65,z+nz*.65);
      }
    }
    const geometry=(data:number[])=>{
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(data,3));
      return g;
    };
    overlay.add(new T.LineSegments(geometry(paths),new T.LineBasicMaterial({color:0x45ffe0,transparent:true,opacity:.65})),
      new T.LineSegments(geometry(normals),new T.LineBasicMaterial({color:0xffb637,depthTest:false})),
      new T.Points(geometry(points),new T.PointsMaterial({color:0xffffff,size:4,sizeAttenuation:false,depthTest:false})));
    tick=raw.tick;
    output.textContent='Tick '+tick+' · '+ms.toFixed(3)+' ms · '+points.length/3+' Treffer · '+
      indexed+' Rasterabfragen · '+scanned+' vollständige Durchläufe · '+candidates+
      ' dynamische Kandidaten · '+casts+' genaue Teilprüfungen';
  }
  const sample=button('128 Abfragen messen',measure);
  sample.id='query-sample';
  const panel=section('Abfrageprofil',sample,output,
    el('p',{},'32 Strahlen, 32 Kugeln, 32 Boxen und 32 Überlappungen. Türkis zeigt die Wege, Weiß die Treffer und Orange die Normalen.'),
    button('Messung ausblenden',clear));
  return {panel,clear,frame(){
    if(tick!==undefined&&tick!==raw.tick){
      tick=undefined;
      disposeObject(overlay);
      overlay.clear();
    }
  }};
}
