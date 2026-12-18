import * as T from 'three';
import {guardView} from './observer.ts';
import {button,checkbox,el,row,section} from '../ui.ts';
import type {PatrolState} from '../../../../packages/engine-runtime/src/patrol.ts';
import type {Perception} from '../../../../packages/engine-runtime/src/perception.ts';

const tasks={patrol:'Patrouille',investigate:'Geräusch prüfen',chase:'Verfolgung',assist:'Unterstützung',search:'Suche',return:'Rückkehr'};
const colors={patrol:0x42f5cc,investigate:0xffcb49,chase:0xff4559,assist:0xff8937,search:0xeb83ff,return:0x6ab6ff};

export function patrolView(root:T.Group,toss:()=>void,move?:(key:"crate"|"vehicle"|"gate")=>void) {
  const group=new T.Group();
  root.add(group);
  group.add(new T.HemisphereLight(0xfffaff,0xb9cafa,1.5));
  const exit=new T.Group();
  group.add(exit);
  const marker=new T.MeshBasicMaterial({color:0x68ffbb});
  const ring=new T.Mesh(new T.RingGeometry(1.22,1.35,48),marker);
  ring.rotation.x=-Math.PI/2;
  exit.add(ring);
  for(const x of [-1.4,1.4]){
    const pillar=new T.Mesh(new T.BoxGeometry(.09,2.4,.09),marker);
    pillar.position.set(x,1.2,0);
    exit.add(pillar);
  }
  const status=el('output',{id:'patrol-result'});
  const toggle=checkbox(true,()=>{});
  toggle.id='patrol-debug';
  const ball=button('Kugel werfen',()=>{toss();ball.disabled=true;});
  ball.id='patrol-ball';
  const actions=move?(['crate','vehicle','gate'] as const).map((key,i)=>{
    const b=button(['Kiste einschieben','Auto verschieben','Holz aufbrechen'][i],()=>{move(key);b.disabled=true;});
    b.id='nav-'+key;
    return b;
  }):[ball];
  const capacity=move?29*29+1:2;
  const cells=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({transparent:true,opacity:.58,depthWrite:false}),capacity);
  cells.frustumCulled=false;
  cells.count=0;
  group.add(cells);
  const matrix=new T.Matrix4(),color=new T.Color();
  const units=Array.from({length:3},(_,i)=>{
    const model=guardView(root);
    const label=el('output',{id:'guard-'+i});
    const line=new T.Line(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(3*capacity),3)),
      new T.LineDashedMaterial({dashSize:.3,gapSize:.18,transparent:true,opacity:.85}));
    line.frustumCulled=false;
    line.geometry.setAttribute('lineDistance',new T.BufferAttribute(new Float32Array(capacity),1));
    const goal=new T.Mesh(new T.RingGeometry(.29,.38,24),new T.MeshBasicMaterial());
    goal.rotation.x=-Math.PI/2;
    group.add(goal,line);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const c=canvas.getContext('2d')!;
    c.fillStyle='white';c.beginPath();c.arc(64,64,59,0,Math.PI*2);c.fill();
    c.font='900 83px Arial';c.fillStyle='#13202e';c.textAlign='center';c.fillText(String(i+1),64,94);
    const badge=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(canvas),depthTest:false}));
    badge.scale.setScalar(.85);
    badge.renderOrder=10;
    group.add(badge);
    return {model,label,line,goal,badge};
  });
  const panel=section(move?'Dynamische Wege':'Schleichparcours',status,
    el('p',{},'Erreiche den grünen Ausgang unentdeckt. WASD bewegt die Figur. Halte C zum Schleichen oder Umschalt zum Sprinten.'),
    row(move?'Wege und Raster':'Sicht und Ziele',toggle),
    ...units.map((u,i)=>row('Wache '+(i+1),u.label)),
    el('div',{className:'buttons'},...actions),
    el('p',{},move?'Türkis zeigt freie Felder, Rot blockierte. Die Linien zeigen die geplanten Wege. R startet neu.':'Die Kugel lenkt Wachen ab. Gestrichelte Linien zeigen ihre Ziele. R startet neu.'));
  function draw(state:PatrolState,eyes:Perception[]) {
    exit.position.set(state.x,.035,state.z);
    const result=state.finished?(state.detected?'Ziel erreicht · entdeckt':'Ziel unentdeckt erreicht!'):(state.detected?'Entdeckt · weiter zum Ziel':'Unentdeckt');
    if(status.textContent!==result) status.textContent=result;
    status.style.color=state.detected?'#ff8b67':'#61f7cc';
    if(state.finished) for(const b of actions) b.disabled=true;
    cells.count=0;
    if(state.cells && toggle.checked){
      const d=state.cells;
      for(let j=0;j<d.length;j+=3){
        const size=d[j+2]?.8:.095;
        cells.setMatrixAt(cells.count,matrix.makeScale(size,1,size).setPosition(d[j],.04,d[j+1]));
        cells.setColorAt(cells.count++,color.set(d[j+2]?0xff3d42:0x72e7dd));
      }
      cells.instanceMatrix.needsUpdate=true;
      if(cells.instanceColor) cells.instanceColor.needsUpdate=true;
    }
    state.guards.forEach((g,i)=>{
      const o=eyes.find(e=>e.id===g.id);
      if(!o) return;
      const {model,label,line,goal,badge}=units[i];
      const tint=colors[g.task];
      const sender=state.guards.findIndex(other=>other.id===g.sender);
      const text=tasks[g.task]+(sender<0?'':' · Funk '+(sender+1))+
        (g.navigation?(g.navigation.partial?' · blockiert':' · Plan '+g.navigation.plans):'');
      if(label.textContent!==text) label.textContent=text;
      label.style.color='#'+tint.toString(16);
      model.view.visible=goal.visible=line.visible=badge.visible=toggle.checked;
      model.draw(o,0,tint);
      if(!toggle.checked) return;
      goal.position.set(g.x,.065,g.z);
      badge.position.set(o.eye[0],2.42,o.eye[2]);
      for(const m of [goal,line,badge]) m.material.color.set(tint);
      const points=line.geometry.getAttribute('position');
      points.setXYZ(0,o.eye[0],.065,o.eye[2]);
      const distances=line.geometry.getAttribute('lineDistance');
      const path=g.navigation?.path??[g.x,g.z];
      let length=0;
      for(let j=0;j<path.length;j+=2){
        const k=j/2;
        length+=Math.hypot(path[j]-points.getX(k),path[j+1]-points.getZ(k));
        points.setXYZ(k+1,path[j],.065,path[j+1]);
        distances.setX(k+1,length);
      }
      line.geometry.setDrawRange(0,1+path.length/2);
      points.needsUpdate=distances.needsUpdate=true;
    });
  }
  return {panel,draw,debug:()=>toggle.checked,reset(){for(const b of actions) b.disabled=false;},dispose(){
    cells.dispose();
    for(const u of units){u.model.dispose();u.badge.material.map?.dispose();u.badge.material.dispose();}
    group.removeFromParent();
    group.traverse(o=>{if(o instanceof T.Mesh || o instanceof T.Line){o.geometry.dispose();o.material.dispose();}});
  }};
}
