import * as T from 'three';
import type {Snapshot} from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import type {Sandbox,PhysicsRaw} from '../../../../packages/engine-runtime/src/physics.ts';
import {checkbox,el,row,section,selectInput} from '../ui.ts';

export function contactLab(root:T.Group,raw:PhysicsRaw,memory:WebAssembly.Memory,restart:()=>void){
  const frame=new T.Group();
  frame.matrixAutoUpdate=false;
  root.add(frame);
  const marker=new T.Mesh(new T.SphereGeometry(.12),new T.MeshBasicMaterial({color:0xff5284,depthTest:false}));
  marker.renderOrder=8;
  frame.add(marker);
  const cube=new T.BoxGeometry();
  const rotor=new T.Mesh(cube,new T.MeshStandardMaterial({color:0xff9a32}));
  rotor.matrixAutoUpdate=false;
  rotor.castShadow=true;
  const pivot=new T.Mesh(new T.CylinderGeometry(.14,.14,1.3,24),new T.MeshStandardMaterial({color:0x58dec5}));
  pivot.position.set(-5,.65,-3);
  const path=new T.Group();
  const arc=new T.LineBasicMaterial({color:0x54f3dc});
  for(const sign of [-1,1]){
    const points=Array.from({length:49},(_,i)=>{
      const a=i*Math.PI/96;
      return new T.Vector3(-5+sign*2*Math.cos(a),1,-3-sign*2*Math.sin(a));
    });
    path.add(new T.Line(new T.BufferGeometry().setFromPoints(points),arc));
  }
  path.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(5,1,2),new T.Vector3(5,1,-2.49)]),arc));
  root.add(rotor,pivot,path);
  const angle=el('output',{id:'lab-angle'});
  const bars=[0xffac47,0x55cdeb,0xf5dfb1].map(color=>{
    const mesh=new T.Mesh(cube,new T.MeshStandardMaterial({color}));
    mesh.castShadow=mesh.receiveShadow=true;
    frame.add(mesh);
    return mesh;
  });
  const max=128;
  const dots=new T.InstancedMesh(new T.SphereGeometry(.06,8,6),new T.MeshBasicMaterial({color:0xffde65,depthTest:false}),max);
  dots.frustumCulled=false;
  dots.renderOrder=7;
  const vertices=new T.BufferAttribute(new Float32Array(max*12),3);
  const lines=new T.LineSegments(new T.BufferGeometry().setAttribute('position',vertices),
    new T.LineBasicMaterial({vertexColors:true,depthTest:false}));
  const colors=new T.BufferAttribute(new Float32Array(max*12),3);
  for(let i=0;i<max*4;i++) colors.setXYZ(i,1,i%4<2?.92:.18,i%4<2?.24:.42);
  lines.geometry.setAttribute('color',colors);
  lines.frustumCulled=false;
  lines.renderOrder=6;
  root.add(dots,lines);
  const matrix=new T.Matrix4(),p=new T.Vector3(),v=new T.Vector3();
  const toggle=checkbox(true,on=>{marker.visible=dots.visible=lines.visible=path.visible=on;});
  toggle.id='lab-vectors';
  const count=el('output',{id:'lab-count'}),peak=el('output',{id:'lab-peak'}),force=el('output');
  const rule=(id:string,label:string)=>{
    const select=selectInput([['0',label],['1','Minimum'],['2','Mittelwert'],['3','Maximum']],'0',restart);
    select.id=id;
    return select;
  };
  const friction=rule('lab-friction','Geometrisches Mittel');
  const bounce=rule('lab-bounce','Standard · Maximum');
  const panel=section('Kontaktprüfstand',
    row('Drehwinkel',angle),
    el('p',{},'Mit N einen Tick ausführen. Der orange Balken dreht sich gegen einen 8 cm breiten Pfosten. Türkis zeigt die Viertelkreise der Enden und die Flugbahn des Würfels.'),
    el('p',{},'Die mittlere Kugel rollt durch den Rahmen. Die rechte trifft den leichten Pfosten. Pink markiert den Schwerpunkt.'),
    row('Reibung',friction),row('Rückprall',bounce),
    row('Kontakte anzeigen',toggle),row('Kontaktproben',count),row('Impuls im Tick',peak),row('Mittlere Kraft',force),
    el('p',{},'Gelb zeigt geschätzte Kontaktpunkte und Normalen, Rot die Impulsrichtung. Die Länge ist logarithmisch skaliert. Angezeigt wird der stärkste Einzelimpuls je Tick.'),
    el('p',{},'Die graue Platte dämpft, die grüne federt bei Standardwerten zurück. Ein Regelwechsel startet den Versuch neu. Mit N den ersten Tick prüfen. Der schnelle Würfel streift die 2 cm dünne Wand.'));
  let id=0,rotorId=0;
  const scale=new T.Vector3(4,.3,.2);
  function reset(lab:NonNullable<Sandbox['lab']>){
    raw.set_material_rules(Number(friction.value),Number(bounce.value));
    id=lab.frame;
    rotorId=lab.rotor;
    bars.forEach((bar,i)=>{
      bar.position.fromArray(lab.parts,i*7).sub(v.fromArray(lab.center));
      bar.scale.fromArray(lab.parts,i*7+3).multiplyScalar(2);
    });
    dots.count=0;lines.geometry.setDrawRange(0,0);
  }
  function apply(s:Snapshot,i:number){
    if(s.ids[i]===rotorId){
      rotor.matrix.fromArray(s.data,i*s.stride).scale(scale);
      rotor.matrixWorldNeedsUpdate=true;
      const m=rotor.matrix.elements;
      const label=(Math.atan2(-m[2],m[0])*180/Math.PI).toFixed(2)+'°';
      if(angle.textContent!==label)angle.textContent=label;
      return true;
    }
    if(s.ids[i]!==id)return false;
    frame.matrix.fromArray(s.data,i*s.stride);
    frame.matrixWorldNeedsUpdate=true;
    return true;
  }
  function draw(hz:number){
    const n=raw.sync_contacts();
    const data=new Float32Array(memory.buffer,raw.contacts_ptr(),9*n);
    let largest=0;
    for(let i=0;i<n;i++){
      const j=9*i;
      v.fromArray(data,j+6);
      const magnitude=v.length();
      largest=Math.max(largest,magnitude);
      if(i>=max)continue;
      p.fromArray(data,j);
      dots.setMatrixAt(i,matrix.makeTranslation(p.x,p.y,p.z));
      vertices.setXYZ(4*i,p.x,p.y,p.z);
      vertices.setXYZ(4*i+1,p.x+.45*data[j+3],p.y+.45*data[j+4],p.z+.45*data[j+5]);
      vertices.setXYZ(4*i+2,p.x,p.y,p.z);
      p.addScaledVector(v.normalize(),Math.log1p(magnitude)*.5);
      vertices.setXYZ(4*i+3,p.x,p.y,p.z);
    }
    dots.count=Math.min(max,n);
    dots.instanceMatrix.needsUpdate=vertices.needsUpdate=true;
    lines.geometry.setDrawRange(0,dots.count*4);
    count.textContent=n>max?max+' / '+n:String(n);
    peak.textContent=largest.toFixed(2)+' N·s';
    force.textContent=(largest*hz).toFixed(1)+' N';
  }
  return {panel,reset,apply,draw,dispose(){
    dots.dispose();cube.dispose();
    rotor.material.dispose();
    pivot.geometry.dispose();pivot.material.dispose();
    arc.dispose();
    for(const line of path.children)(line as T.Line).geometry.dispose();
    rotor.removeFromParent();pivot.removeFromParent();path.removeFromParent();
    for(const o of [dots,lines,marker]){o.geometry.dispose();o.material.dispose();}
    for(const bar of bars)bar.material.dispose();
    frame.removeFromParent();dots.removeFromParent();lines.removeFromParent();
  }};
}
