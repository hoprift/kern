import * as T from 'three';
import {checkbox,el,row,section,slider} from '../ui.ts';
import {SpatialQueries,type QueryRaw} from '../../../../packages/engine-runtime/src/queries.ts';
import type {TerrainHeights} from '../../../../packages/engine-runtime/src/collision.ts';

const labels=['Hang','Kuppe','Lochrand'];
const colors=[0xffb84b,0x68f7e0,0xff7963];

function clear(group:T.Group){
  group.traverse(o=>{
    if(o instanceof T.Mesh || o instanceof T.Line){
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
  group.clear();
}

function relief(group:T.Group,t:TerrainHeights){
  const vertices:number[]=[],tints:number[]=[],walls:number[]=[],rim:number[]=[];
  const point=(i:number,j:number)=>new T.Vector3(t.origin[0]+i*t.cell,t.heights[j*t.nx+i],t.origin[1]+j*t.cell);
  const hole=(i:number,j:number)=>t.holes?.[j*(t.nx-1)+i];
  const low=new T.Color(0x103554),high=new T.Color(0x52a294);
  for(let j=0;j<t.nz-1;j++)for(let i=0;i<t.nx-1;i++){
    if(hole(i,j))continue;
    const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
    // Same a-c diagonal and missing cells as Heightfield::triangles.
    for(const p of [a,c,b,a,d,c]){
      vertices.push(...p.toArray());
      tints.push(...low.clone().lerp(high,p.y/5).toArray());
    }
    function side(u:T.Vector3,v:T.Vector3,edge:boolean,gap:boolean){
      if(!edge && !gap)return;
      if(!edge)rim.push(...u.toArray(),...v.toArray());
      const x=u.clone().setY(.01),y=v.clone().setY(.01);
      for(const p of [u,v,x,x,v,y])walls.push(...p.toArray());
    }
    side(a,b,j===0,!!hole(i,j-1));
    side(b,c,i===t.nx-2,!!hole(i+1,j));
    side(c,d,j===t.nz-2,!!hole(i,j+1));
    side(d,a,i===0,!!hole(i-1,j));
  }
  function geometry(data:number[]){
    return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(data,3));
  }
  const geo=geometry(vertices);
  geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  geo.computeVertexNormals();
  const top=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
  top.receiveShadow=true;
  const grid=new T.LineSegments(new T.WireframeGeometry(geo),new T.LineBasicMaterial({color:0xc2fff2,transparent:true,opacity:.22}));
  const sides=new T.Mesh(geometry(walls),new T.MeshBasicMaterial({color:0x12263a,side:T.DoubleSide}));
  group.add(top,sides,grid);
  for(let i=0;i<rim.length;i+=6){
    const a=new T.Vector3().fromArray(rim,i),b=new T.Vector3().fromArray(rim,i+3);
    const line=new T.Mesh(new T.BoxGeometry(.06,.05,t.cell),new T.MeshBasicMaterial({color:colors[2]}));
    line.position.lerpVectors(a,b,.5);line.lookAt(b);group.add(line);
  }
  labels.forEach((text,i)=>{
    const canvas=document.createElement('canvas');
    canvas.width=500;canvas.height=100;
    const g=canvas.getContext('2d')!;
    g.fillStyle='#12263a';g.fillRect(0,0,500,100);
    g.fillStyle='#'+colors[i].toString(16);g.fillRect(0,0,95,100);
    g.fillStyle='#102330';g.font='bold 54px Arial';g.fillText('0'+(i+1),18,70);
    g.fillStyle='white';g.fillText(text.toUpperCase(),122,70);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const tag=new T.Mesh(new T.PlaneGeometry(3.35,.67),new T.MeshBasicMaterial({map}));
    tag.position.set((i-1)*6,.52,t.origin[1]+(t.nz-1)*t.cell+.03);
    group.add(tag);
  });
  return grid;
}

export function terrainLab(root:T.Group,raw:QueryRaw,memory:WebAssembly.Memory){
  const group=new T.Group(),surface=new T.Group(),probes=new T.Group();
  root.add(group);
  group.add(surface,probes,new T.HemisphereLight(0xfffaff,0x9fc1e4,1.3));
  const batch=new SpatialQueries();
  const stats=labels.map((_,i)=>el('output',{id:'terrain-'+i}));
  let radius=.78,offset=.42,grid:T.LineSegments;
  const show=checkbox(true,v=>{grid.visible=v;});
  show.id='terrain-grid';
  const panel=section('Kugel gegen Gelände',
    el('p',{},'Drei senkrechte Abfragen. Weiß markiert Kontaktpunkt und Normale. Der Ring liegt in der Kontaktebene.'),
    row('Radius (m)',slider(radius,.1,1.4,.01,v=>{radius=v;draw();})),
    row('Abstand zum Rand (m)',slider(offset,0,1.5,.01,v=>{offset=v;draw();})),
    row('Dreiecke',show),...stats.map((s,i)=>row(labels[i]+' · Weg',s)));
  panel.id='terrain-panel';
  function draw(){
    clear(probes);
    const starts=[[-5.7,8,.6],[0,8,0],[4+offset,8,-.5]] as const;
    const hits=batch.run(raw,memory,starts.map(origin=>({kind:'sphere',origin,direction:[0,-1,0],range:8,radius})));
    starts.forEach((origin,i)=>{
      const h=hits[i][0],color=colors[i];
      stats[i].textContent=h?h.distance.toFixed(2)+' m':'Durchgang frei';
      const center=new T.Vector3(...origin);
      center.y-=h?.distance??8;
      const path=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(...origin),center]),
        new T.LineDashedMaterial({color,dashSize:.14,gapSize:.1}));
      path.computeLineDistances();
      probes.add(path);
      const shell=new T.Mesh(new T.SphereGeometry(radius,48,32),new T.MeshStandardMaterial({
        color,roughness:.27,transparent:true,opacity:h ? .7 : .2,depthWrite:false,
      }));
      shell.position.copy(center);probes.add(shell);
      const ring=(r:number,p:T.Vector3,n:T.Vector3,tint:number)=>{
        const m=new T.Mesh(new T.TorusGeometry(r,.018,8,64),new T.MeshBasicMaterial({color:tint}));
        m.position.copy(p);m.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),n);probes.add(m);
      };
      ring(radius,center,new T.Vector3(0,1,0),color);
      ring(radius,center,new T.Vector3(0,0,1),color);
      if(!h)return;
      const p=new T.Vector3(...h.point),n=new T.Vector3(...h.normal);
      ring(.46,p.clone().addScaledVector(n,.025),n,0xffffff);
      const dot=new T.Mesh(new T.SphereGeometry(.09),new T.MeshBasicMaterial({color:0xffffff,depthTest:false,transparent:true}));
      dot.position.copy(p);dot.renderOrder=5;
      const arrow=new T.ArrowHelper(n,p,radius*2+.55,0xffffff,.26,.18);
      for(const a of [arrow.line,arrow.cone]){
        a.geometry=a.geometry.clone();
        a.material=(a.material as T.Material).clone();
        a.material.depthTest=false;a.material.transparent=true;a.renderOrder=6;
      }
      probes.add(dot,arrow);
    });
  }
  return {panel,reset(t:TerrainHeights){
    clear(surface);grid=relief(surface,t);grid.visible=show.checked;draw();
  },dispose(){group.removeFromParent();clear(group);}};
}
