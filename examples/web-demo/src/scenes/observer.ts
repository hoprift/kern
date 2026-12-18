import * as T from 'three';
import { FAN_POINTS, type Perception } from '../../../../packages/engine-runtime/src/perception.ts';
import { button, checkbox, el, row, section } from '../ui.ts';

const color={calm:0x42f5cc,curious:0xffbc43,alert:0xff465e};
const states={calm:'Ruhig',curious:'Aufmerksam',alert:'Alarmiert'};
const sounds={none:'–',step:'Schritte',vehicle:'Fahrzeug',impact:'Aufprall',break:'Bruch'};

export function guardView(root:T.Group) {
  const view=new T.Group();
  const guard=new T.Group();
  root.add(guard,view);
  const visor=new T.MeshBasicMaterial();
  const armor=new T.MeshStandardMaterial({color:0xe6edf4,roughness:.5});
  const dark=new T.MeshStandardMaterial({color:0x192331});
  function part(x:number,y:number,z:number,w:number,h:number,d:number,mat:T.Material) {
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    m.position.set(x,y,z);
    m.castShadow=true;
    guard.add(m);
    return m;
  }
  const limbs:T.Mesh[]=[];
  let stride=0;
  for(const sign of [-1,1]) {
    const leg=part(sign*.16,.78,0,.2,.78,.28,dark);
    const arm=part(sign*.35,1.32,0,.15,.56,.25,armor);
    leg.geometry.translate(0,-.39,0);
    arm.geometry.translate(0,-.28,0);
    limbs.push(leg,arm);
  }
  part(0,1.03,0,.54,.67,.36,armor);
  part(0,1.55,0,.46,.39,.42,dark);
  part(0,1.65,0,.49,.21,.45,armor);
  part(0,1.55,.23,.41,.09,.05,visor);
  part(0,1.14,.19,.3,.08,.04,visor);

  const vertices=new T.BufferAttribute(new Float32Array((FAN_POINTS+1)*3),3);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',vertices);
  geometry.setIndex(Array.from({length:FAN_POINTS-1},(_,i)=>[0,i+1,i+2]).flat());
  const fan=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,opacity:.27,depthWrite:false}));
  const edge=new T.LineLoop(geometry.clone(),new T.LineBasicMaterial());
  edge.geometry.setIndex(null);
  edge.geometry.setAttribute('position',vertices);
  fan.frustumCulled=edge.frustumCulled=false;
  view.add(fan,edge);

  function circle(tint:number,width=.045) {
    const m=new T.Mesh(new T.RingGeometry(1-width,1,128),new T.MeshBasicMaterial({color:tint,side:T.DoubleSide,transparent:true,depthWrite:false}));
    m.rotation.x=-Math.PI/2;
    view.add(m);
    return m;
  }
  const base=circle(0xffffff,.09),marker=circle(0xff465e,.1);
  const sound=circle(0xffc15e,.009),pulse=circle(0xffd26d,.025),source=circle(0xffb13b,.16);
  const ray=new T.Mesh(new T.CylinderGeometry(.026,.026,1,8),new T.MeshBasicMaterial({color:0xff465e}));
  view.add(ray);
  const up=new T.Vector3(0,1,0),direction=new T.Vector3();
  function draw(o:Perception,car:number,tint=color[o.attention]) {
    const [x,,z]=o.eye;
    const step=Math.hypot(guard.position.x-x,guard.position.z-z);
    stride+=step*4;
    const swing=step>.001 && step<1?Math.sin(stride)*.42:0;
    limbs[0].rotation.x=limbs[3].rotation.x=swing;
    limbs[1].rotation.x=limbs[2].rotation.x=-swing;
    guard.position.set(x,0,z);
    guard.rotation.y=o.yaw;
    visor.color.set(tint);
    if(!view.visible) return;
    const visible=o.attention==='alert';
    drawVision(o,car,visible);
  }
  function dispose() {
    for(const group of [view,guard]) {
      group.removeFromParent();
      group.traverse(o=>{
        if(o instanceof T.Mesh || o instanceof T.Line) {o.geometry.dispose();o.material.dispose();}
      });
    }
  }
  function drawVision(o:Perception,car:number,visible:boolean) {
    const [x,y,z]=o.eye;
    base.material.color.copy(visor.color);
    base.position.set(x,.04,z);
    fan.material.color.copy(visor.color);
    edge.material.color.copy(visor.color);
    vertices.setXYZ(0,x,.02,z);
    for(let i=0;i<FAN_POINTS;i++) vertices.setXYZ(i+1,o.fan[2*i],.02,o.fan[2*i+1]);
    vertices.needsUpdate=true;
    marker.visible=!!o.target;
    marker.position.set(o.lastSeen[0],.05,o.lastSeen[2]);
    marker.scale.setScalar(o.target===car?1.7:.72);
    ray.visible=visible;
    if(visible) {
      direction.fromArray(o.lastSeen).sub(ray.position.set(x,y,z));
      ray.position.addScaledVector(direction,.5);
      ray.scale.y=direction.length();
      ray.quaternion.setFromUnitVectors(up,direction.normalize());
    }
    source.visible=pulse.visible=sound.visible=!!o.soundSeconds;
    source.position.set(o.origin[0],.06,o.origin[2]);
    source.scale.setScalar(.52);
    sound.position.copy(source.position);
    pulse.position.copy(source.position);
    sound.scale.setScalar(o.radius);
    sound.material.opacity=.55;
    pulse.scale.setScalar(.6+(o.radius-.6)*(1-o.soundSeconds/2));
    pulse.material.opacity=o.soundSeconds/2;
  }
  return {view,draw,dispose};
}

export function observerView(root:T.Group,throwBall:()=>void,breakCover:()=>void) {
  const model=guardView(root);
  const view=model.view;
  const label=el('output',{id:'observer-state'});
  const heard=el('output',{id:'observer-heard'});
  const target=el('output',{id:'observer-target'});
  const toggle=checkbox(true,enabled=>{view.visible=enabled;});
  toggle.id='observer-debug';
  const ball=button('Kugel werfen',throwBall);
  const blast=button('Deckung sprengen',breakCover);
  ball.id='observer-ball';
  blast.id='observer-blast';
  const panel=section('KI · Sicht und Gehör',row('Aufmerksamkeit',label),row('Sicht',target),row('Gehör',heard),
    row('Sichtfeld und Schall',toggle),
    el('div',{className:'buttons'},ball,blast),
    el('p',{},'Play starten. Die Kugel trifft links die Wand. Sprenge dann die Deckung oder fahre durch die Kisten. Gelbe Ringe zeigen Geräusche, der rote Kreis die letzte Sichtung.'));
  function draw(o:Perception,car:number) {
    model.draw(o,car);
    label.style.color='#'+color[o.attention].toString(16);
    label.textContent=states[o.attention];
    const visible=o.attention==='alert';
    const name=o.target===car?'Auto':'Figur';
    target.textContent=!o.target?'Kein Sichtkontakt':visible?name+' sichtbar':name+' zuletzt · '+o.sightSeconds.toFixed(1)+' s Rest';
    heard.textContent=o.noise==='none'?'–':sounds[o.noise]+' · '+o.radius.toFixed(1)+' m';
  }
  return {panel,draw,debug:()=>toggle.checked,dispose:model.dispose};
}
