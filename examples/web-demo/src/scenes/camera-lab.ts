import * as T from 'three';
import {CameraRig,chase,spatialCamera,type CameraTrace} from '../../../../packages/engine-runtime/src/camera/index.ts';
import type {QueryRaw} from '../../../../packages/engine-runtime/src/queries.ts';
import {el,section,row,slider,checkbox} from '../ui.ts';
import type {SceneContext,CameraTarget} from './types.ts';

export function cameraLab(ctx:SceneContext,raw:QueryRaw & {readonly has_terrain:boolean},id:()=>number){
  const root=new T.Group(), overlay=new T.Group();
  root.add(overlay);
  ctx.viewport.root.add(root);
  const board=document.createElement('canvas');
  board.width=board.height=512;
  const g=board.getContext('2d')!;
  g.fillStyle='#ffae3e';g.fillRect(0,0,512,512);
  g.strokeStyle='#483323';g.lineWidth=7;g.strokeRect(12,12,488,488);
  g.fillStyle='#312b29';
  for(let i=0;i<8;i++){
    const x=34+i*56;
    g.beginPath();g.moveTo(x,445);g.lineTo(x+26,445);g.lineTo(x+48,482);g.lineTo(x+22,482);g.fill();
  }
  g.font='bold 34px Arial';g.fillText('KERN    /    98',38,67);
  g.font='bold 175px Arial';g.fillText('01',34,352);
  for(const x of [380,435]){
    g.beginPath();g.moveTo(x,250);g.lineTo(x+36,297);g.lineTo(x,344);g.stroke();
  }
  const map=new T.CanvasTexture(board);map.colorSpace=T.SRGBColorSpace;
  root.add(new T.HemisphereLight(0xfffaff,0x9fc1e4,1.3));
  const cyan=0x44ffdb, coral=0xff6353, white=0xe6f4ff;
  const trace:CameraTrace={pivot:[0,0,0],desired:[0,0,0],radius:0};
  const options={distance:9,collisionRadius:.4,recover:3};
  const rig=new CameraRig(chase(options),{collide:spatialCamera(raw,ctx.runtime.memory,id,trace)});
  let following=false;
  function reset(){
    rig.setMode(chase(options),0);
    if(ctx.viewport.cameraMode==='vehicle.chase')ctx.viewport.rig.setMode(chase(options),0);
  }
  const status=el('output',{id:'cam-state'});
  const length=el('output',{id:'cam-length'});
  const debug=checkbox(true,()=>{});
  debug.id='cam-debug';
  const panel=section('Kameraprüfstand',
    el('p',{},'Play bewegt den Block zur Seite. Die Regler gelten für Orbit-Vorschau und Verfolger. Im Orbit zeigt Türkis die Verfolgerkamera, Weiß das Ziel und Rot den Kontakt.'),
    row('Sicht',status),row('Abstand',length),row('Hilfslinien',debug),
    row('Distanz (m)',slider(9,5,12,.25,v=>{options.distance=v;reset();})),
    row('Radius (m)',slider(.4,.1,.8,.05,v=>{options.collisionRadius=v;reset();})),
    row('Rückkehr (1/s)',slider(3,1,10,.5,v=>{options.recover=v;reset();})));
  panel.id='cam-panel';
  const basic=(color:number)=>new T.MeshBasicMaterial({color});
  function block(parent:T.Group,x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),basic(color));
    m.position.set(x,y,z);parent.add(m);return m;
  }
  // Measurement marks along the boom and the sliding barrier.
  for(const x of [-1.52,1.52]){
    block(root,x,.014,0,.045,.02,14,0xa0b0ba);
    for(let i=-7;i<=7;i++)block(root,x,.025,i,i%2===0 ? .45 : .24,.02,.04,0xc3cfdd);
  }
  for(const z of [-3.34,.14]){
    block(root,1.75,.033,z,9,.03,.18,0x151d27);
    for(let i=0;i<24;i++)block(root,-2.5+i*.37,.054,z,.15,.02,.17,0xf5b64e).rotation.y=.35;
  }
  for(const z of [-6,-3,0,3,6])block(root,-2.8,2,z,.06,3.8,.08,0xffba57);
  const unit=new T.Vector3(0,0,1);
  function line(color:number,through=false){
    const m=new T.Mesh(new T.CylinderGeometry(.025,.025,1,10),basic(color));
    if(through){
      m.material.depthTest=false;m.material.transparent=true;m.material.opacity=.6;
    }
    overlay.add(m);
    return (a:T.Vector3,b:T.Vector3)=>{
      const v=b.clone().sub(a);
      m.position.lerpVectors(a,b,.5);
      m.scale.y=v.length();
      m.visible=m.scale.y>.001;
      if(m.visible)m.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,v.normalize());
    };
  }
  function marker(color:number,ghost=false){
    const g=new T.Group();
    overlay.add(g);
    const mat=new T.MeshBasicMaterial({color,wireframe:ghost});
    const body=new T.Mesh(new T.BoxGeometry(.61,.46,.54),mat);
    const lens=new T.Mesh(new T.CylinderGeometry(.3,.17,.28,12),mat);
    lens.rotation.x=Math.PI/2;lens.position.z=.4;
    g.add(body,lens);
    return g;
  }
  const actual=marker(cyan),desired=marker(white,true);
  const shell=new T.Mesh(new T.SphereGeometry(1,28,16),new T.MeshBasicMaterial({color:cyan,transparent:true,opacity:.18}));
  const contact=new T.Mesh(new T.SphereGeometry(.115,20,16),basic(coral));
  const pivot=new T.Mesh(new T.SphereGeometry(.09,20,16),basic(cyan));
  overlay.add(shell,contact,pivot);
  const arm=line(cyan),blocked=line(coral,true),normal=line(coral);
  function label(text:string,color:string){
    const c=document.createElement('canvas');c.width=512;c.height=100;
    const g=c.getContext('2d')!;
    g.fillStyle='#101b29';g.fillRect(0,0,512,100);
    g.fillStyle=color;g.fillRect(0,0,14,100);
    g.font='bold 44px Arial';g.fillText(text,36,66);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    const tag=new T.Sprite(new T.SpriteMaterial({map,depthTest:false}));
    tag.scale.set(2.6,.51,1);tag.renderOrder=8;overlay.add(tag);
    return tag;
  }
  const now=label('KAMERAPOSITION','#44ffdb'),goal=label('WUNSCHPOSITION','#e6f4ff');
  function draw(dt:number,target?:CameraTarget){
    const chaseView=ctx.viewport.cameraMode==='vehicle.chase';
    if(chaseView && !following)ctx.viewport.rig.setMode(chase(options),0);
    following=chaseView;
    overlay.visible=debug.checked && ctx.viewport.cameraMode==='orbit' && !!target;
    if(!target)return;
    const facing=unit.clone().applyQuaternion(target.quaternion);
    const pose=rig.update(dt,{position:target.position.toArray(),yaw:Math.atan2(facing.x,facing.z)});
    pivot.position.fromArray(trace.pivot);
    desired.position.fromArray(trace.desired);
    actual.position.fromArray(pose.position);
    const remaining=actual.position.distanceTo(desired.position);
    const state=trace.hit?(trace.hit.entity?'Körper':'Wand'):remaining>.05?'Rückkehr':'Frei';
    if(status.textContent!==state)status.textContent=state;
    const value=pivot.position.distanceTo(actual.position).toFixed(2)+' m';
    if(length.textContent!==value)length.textContent=value;
    if(!overlay.visible)return;
    for(const g of [actual,desired])g.lookAt(pivot.position);
    now.position.copy(actual.position);now.position.y+=1;
    goal.position.copy(desired.position);goal.position.y+=1;
    goal.visible=desired.visible=remaining>2.9;
    shell.position.copy(actual.position);shell.scale.setScalar(trace.radius);
    arm(pivot.position,actual.position);
    blocked(actual.position,desired.position);
    contact.visible=!!trace.hit;
    if(trace.hit){
      contact.position.fromArray(trace.hit.point);
      normal(contact.position,contact.position.clone().addScaledVector(new T.Vector3(...trace.hit.normal),.55));
    }else normal(pivot.position,pivot.position);
  }
  return {panel,reset,draw,map,dispose(){
    map.dispose();
    root.removeFromParent();
    root.traverse(o=>{
      if(o instanceof T.Mesh || o instanceof T.Sprite){
        if(o instanceof T.Mesh)o.geometry.dispose();
        o.material.map?.dispose();o.material.dispose();
      }
    });
  }};
}
