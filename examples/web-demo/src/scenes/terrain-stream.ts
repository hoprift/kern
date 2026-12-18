import * as T from 'three';
import type {LoadedFormaWorld} from '../../../../packages/engine-runtime/src/forma/loader.ts';
import {checkbox,el,row,section,slider} from '../ui.ts';
import type {SceneContext} from './types.ts';

// Structural subset of the pinned kern-valley-r1 TerrainChunks implementation.
interface Tiles {
  root:T.Group;
  cols:number;
  rows:number;
  size:number;
  opts:{viewDistance:number;release:number;lodDistances:number[];budgetMs:number;style:string};
  material:T.Material;
  chunks:Map<number,{mesh:T.Mesh|null;step:number;want:number}>;
  forcedStep:number;
  lodBias:number;
  computeBoxes():void;
  update(camera:T.Camera):void;
  dispose():void;
}

export function terrainStream(ctx:SceneContext,loaded:LoadedFormaWorld,errors:Set<string>){
  const {world,profile}=loaded;
  const ground=profile?.terrain;
  if(!ground || !world.terrain || !world.update) throw Error('Terrain für Streaming fehlt');
  const near=(world as unknown as {chunks:Tiles}).chunks;
  const data=world.terrain as typeof world.terrain & {matA:Uint8Array;matB:Uint8Array;matT:Uint8Array};
  // Seed the visual field for distant terrain and border normals. The engine
  // only reads the separate, immutable profile, even during asynchronous loads.
  data.heights.set(ground.heights);
  if(ground.holes) data.holes!.set(ground.holes);
  const n=ground.nx*ground.nz;
  [data.matA,data.matB,data.matT].forEach((a,i)=>a.set(ground.materials.subarray(i*n,(i+1)*n)));
  near.computeBoxes();
  Object.assign(near.opts,{viewDistance:128,release:1.2,lodDistances:[.75,1.5],budgetMs:4});
  // One coarse mesh per tile stays available through teleports and fetch failures.
  const TerrainChunks=near.constructor as new(data:unknown,options:object)=>Tiles;
  const far=new TerrainChunks(data,{chunk:near.size,material:near.material,style:near.opts.style,shadows:false});
  far.forcedStep=4;
  far.update(ctx.viewport.camera);
  near.root.parent!.add(far.root);
  let baseBytes=0;
  for(const c of far.chunks.values()) if(c.mesh){
    c.mesh.frustumCulled=true;
    baseBytes+=c.mesh.userData.bytes;
  }
  const status=el('output',{id:'stream-count'});
  const geometry=el('output',{id:'stream-size'});
  const health=el('output',{id:'stream-state'});
  const canvas=el('canvas',{width:400,height:310,id:'stream-map'});
  canvas.style.cssText='position:absolute;left:16px;bottom:54px;width:200px;height:auto;display:none;max-width:35%;pointer-events:none;z-index:5;border-radius:12px';
  canvas.hidden=true;
  document.getElementById('viewport')!.append(canvas);
  const toggle=checkbox(false,on=>{canvas.hidden=!on;canvas.style.display=on?'block':'none';});
  toggle.id='stream-debug';
  let scale=1;
  const detail=slider(100,50,125,5,v=>{scale=v/100;});
  detail.id='stream-detail';
  ctx.settings.append(section('Terrain-Streaming',row('Detailkarte',toggle),row('LOD-Reichweite (%)',detail),
    row('Aktiv / gesamt',status),row('Geometrie',geometry),row('Details',health),
    el('p',{},'Grün zeigt volle Auflösung, Blau mittlere und Violett grobe Details. Grau markiert das Basisgelände.')));
  const pen=canvas.getContext('2d')!;
  const update=world.update.bind(world),dispose=world.dispose.bind(world);
  let previous='';
  world.update=(camera,time)=>{
    near.lodBias=scale*ctx.viewport.profile.detail;
    const result=update(camera,time);
    let active=0,bytes=baseBytes,resident=0;
    const draw=!canvas.hidden;
    if(draw){
      pen.fillStyle='#101927ed';pen.fillRect(0,0,400,310);
      pen.font='bold 20px Arial';pen.fillStyle='#fff';pen.fillText('KERN    /    TERRAIN',22,34);
    }
    for(const [key,c] of near.chunks){
      const live=!!(c.mesh && c.want);
      far.chunks.get(key)!.mesh!.visible=!live;
      if(c.mesh){resident++;bytes+=c.mesh.userData.bytes;}
      if(live) active++;
      if(draw){
        pen.fillStyle=!live?'#374458':c.step===1?'#52e9aa':c.step===2?'#51b5ff':'#a382f4';
        pen.fillRect(22+key%near.cols*30,54+Math.floor(key/near.cols)*30,27,27);
      }
    }
    const size=(bytes/1048576).toFixed(2)+' MiB';
    const count=active+' / '+near.chunks.size;
    if(draw){
      const p=ctx.viewport.camera.position;
      const unit=30/(near.size*data.cell);
      pen.beginPath();pen.arc(22+(p.x-data.origin[0])*unit,54+(p.z-data.origin[1])*unit,7,0,2*Math.PI);
      pen.fillStyle='white';pen.fill();pen.lineWidth=3;pen.strokeStyle='#122031';pen.stroke();
      for(const [i,t] of ['AKTIV',count,'GEOMETRIE',size,'LOD','1 · 2 · 4'].entries()){
        pen.fillStyle=i%2?'#fff':'#9db4ca';pen.font=i%2?'bold 22px Arial':'16px Arial';
        pen.fillText(t,275,78+i*36);
      }
    }
    const info=errors.size?'Basisgelände · Ladefehler':resident+' im Speicher';
    if(previous!==count+size+info){
      previous=count+size+info;
      status.textContent=count;geometry.textContent=size;health.textContent=info;
    }
    return result;
  };
  world.dispose=()=>{canvas.remove();far.dispose();dispose();};
}
