import * as T from 'three';
import {button,checkbox,el,row,section} from '../ui.ts';
import {JOINT_STRIDE,jointBuffer,type JointRaw} from '../../../../packages/engine-runtime/src/joints.ts';
import type {Sandbox} from '../../../../packages/engine-runtime/src/physics.ts';

const tints=[0xffb345,0x3fe2c9,0x58abff,0xff6759];
const labels=['Starr','Scharnier','Feder','Seil'];

function plate(index:number){
  const c=document.createElement('canvas');
  c.width=640;c.height=100;
  const g=c.getContext('2d')!;
  g.fillStyle='#192532';g.fillRect(0,0,640,100);
  g.fillStyle='#'+tints[index].toString(16).padStart(6,'0');
  g.fillRect(0,0,105,100);
  g.fillStyle='#102030';g.font='bold 54px Arial';g.fillText('0'+(index+1),22,70);
  g.fillStyle='#e3f0fa';g.fillText(labels[index].toUpperCase(),136,70);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  return new T.Mesh(new T.PlaneGeometry(3.2,.5),new T.MeshBasicMaterial({map}));
}

// The spring shares one tube mesh. Stretch it between the sampled anchors.
class Coil extends T.Curve<T.Vector3>{
  constructor(){super();}
  override getPoint(t:number,v=new T.Vector3()){
    const r=.21*Math.min(1,t*20,(1-t)*20);
    return v.set(r*Math.cos(18*Math.PI*t),t,r*Math.sin(18*Math.PI*t));
  }
}

export function jointLab(root:T.Group,raw:JointRaw & {apply_impulse:(id:number,x:number,y:number,z:number)=>boolean},memory:WebAssembly.Memory){
  const group=new T.Group();
  root.add(group);
  group.add(new T.HemisphereLight(0xfffaff,0x9fc1e4,1.8));
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>{
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.65}));
    m.position.set(x,y,z);
    m.receiveShadow=m.castShadow=true;
    group.add(m);
    return m;
  };
  box(0,3.54,-1.85,17.1,7.08,.24,0x253447);
  box(0,6.37,0,17,.85,.58,0x101924);
  for(const x of [-8.35,8.35])box(x,3.18,0,.24,6.36,.42,0x52667a);
  const axis=new T.ArrowHelper(new T.Vector3(0,0,1),new T.Vector3(),1.1,tints[1],.22,.14);
  const dial=new T.Mesh(new T.RingGeometry(1.86,1.91,60,1,-Math.PI*.75,Math.PI*.5),new T.MeshBasicMaterial({color:tints[1]}));
  dial.position.set(-2,5.6,-1.4);
  group.add(axis,dial);
  for(let i=-3;i<=3;i++){
    const a=i*Math.PI/12;
    box(-2+1.94*Math.sin(a),5.6-1.94*Math.cos(a),-1.4,.035,i%3===0?.34:.17,.04,tints[1]).rotation.z=a;
  }
  const up=new T.Vector3(0,1,0);
  const direction=new T.Vector3(),f=new T.Vector3();
  const stations=labels.map((_,i)=>{
    const x=-6+4*i;
    const sign=plate(i);
    sign.position.set(x,6.37,.3);
    group.add(sign);
    box(x,5.91,0,.19,.52,.2,0x8495ad);
    box(x,.002,0,3.8,.004,3.1,0x364459);
    box(x,.007,1.5,3.75,.004,.075,tints[i]);
    for(let k=0;k<=10;k++)box(x-1.72,.5+k*.46,-1.71,k%2?.1:.22,.022,.03,0x728da7);
    const geo=i===2?new T.TubeGeometry(new Coil(),240,.038,8,false):
      new T.CylinderGeometry(i===3?.036:.085,i===3?.036:.085,1,12).translate(0,.5,0);
    const link=new T.Mesh(geo,new T.MeshStandardMaterial({color:tints[i],metalness:.18,roughness:.36}));
    link.castShadow=true;
    const arrow=new T.ArrowHelper(up,new T.Vector3(),1,0xffda66,.2,.13);
    const dot=new T.Mesh(new T.SphereGeometry(.09),new T.MeshBasicMaterial({color:0xffffff,depthTest:false}));
    dot.renderOrder=5;
    group.add(arrow,link,dot);
    return {link,sign,arrow,dot,center:new T.Vector3(),status:el('output',{id:'joint-'+i})};
  });
  let loads:number[]=[];
  const toggle=checkbox(true,()=>{});
  toggle.id='joint-debug';
  const push=button('Anstoßen',()=>{
    raw.apply_impulse(loads[0],6,0,0);
    raw.apply_impulse(loads[1],8,0,0);
    raw.apply_impulse(loads[2],0,-10,0);
    raw.apply_impulse(loads[3],-5,0,0);
  });
  push.id='joint-push';
  const snap=button('Seil überlasten',()=>raw.apply_impulse(loads[3],0,-36,0));
  snap.id='joint-break';
  const panel=section('Gelenkprüfstand',
    el('p',{},'Vier Lasten mit je 3 kg. Starre Verbindung, Scharnier mit ±45°, gedämpfte Feder und Seil mit 160 N Bruchlast.'),
    el('div',{className:'buttons'},push,snap),
    row('Kräfte und Achse',toggle),
    ...stations.map((s,i)=>row(labels[i],s.status)),
    el('p',{},'Gelbe Pfeile zeigen die Reaktionskräfte auf die Lasten. Türkis markiert die Drehachse. R setzt alle Verbindungen zurück.'));
  function draw(){
    const data=jointBuffer(raw,memory);
    axis.visible=dial.visible=toggle.checked;
    for(let i=0;i<stations.length;i++){
      const {link,arrow,dot,center,status}=stations[i];
      const j=JOINT_STRIDE*i;
      if(j>=data.length)continue;
      const broken=!!data[j+2];
      link.visible=!broken;
      link.position.fromArray(data,j+4);
      direction.subVectors(center,link.position);
      link.scale.y=direction.length();
      link.quaternion.setFromUnitVectors(up,direction.normalize());
      if(i===1){
        axis.position.copy(link.position);
        axis.setDirection(direction.fromArray(data,j+10));
      }
      f.fromArray(data,j+14);
      const force=f.length();
      arrow.visible=toggle.checked && !broken && force>.01;
      dot.visible=toggle.checked && !broken;
      dot.position.copy(link.position);
      if(arrow.visible){
        arrow.position.copy(center);arrow.position.z+=.67;
        arrow.setDirection(f.normalize());
        arrow.setLength(Math.min(2,.035*force),.18,.12);
      }
      if(i===3)snap.disabled=broken;
      const value=broken?'Gerissen · ':i===1?Math.round(data[j+13]*180/Math.PI)+'° · ':i>1?data[j+17].toFixed(2)+' m · ':'';
      const text=value+force.toFixed(1)+' N';
      if(status.textContent!==text)status.textContent=text;
    }
  }
  return {panel,draw,reset(rig:NonNullable<Sandbox['rig']>){loads=rig.loads;snap.disabled=false;},
    color(id:number){return tints[loads.indexOf(id)]??0xabbccc;},
    position(id:number,m:Float32Array,offset:number){
      const i=loads.indexOf(id);
      if(i>=0)stations[i].center.fromArray(m,offset+12);
    },
    dispose(){
      group.removeFromParent();
      for(const s of stations)s.sign.material.map?.dispose();
      group.traverse(o=>{if(o instanceof T.Mesh || o instanceof T.Line){o.geometry.dispose();o.material.dispose();}});
    }};
}
