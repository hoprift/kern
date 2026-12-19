import * as T from 'three';
import {checkbox,el,row,section,selectInput} from '../ui.ts';
import {QUERY_LANES,QUERY_TARGETS,type SandboxEntity} from '../../../../packages/engine-runtime/src/physics.ts';
import {SpatialQueries,type QueryRaw,type SpatialQuery} from '../../../../packages/engine-runtime/src/queries.ts';

const colors=[0x4effdf,0xffbb49,0x82aaff];
const names=['Strahl','Kugel','Box'];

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

export function queryLab(root:T.Group,raw:QueryRaw,memory:WebAssembly.Memory){
  const group=new T.Group();
  root.add(group);
  const batch=new SpatialQueries();
  let entities:SandboxEntity[]=[];
  const refresh=()=>draw(entities);
  const triggers=checkbox(true,refresh);
  triggers.id='query-triggers';
  const layers=selectInput([['6','Alle'],['2','Boxen'],['4','Kugeln']],'6',refresh);
  layers.id='query-layers';
  const mode=selectInput([['cast','Gesamte Strecke'],['overlap','Überlappung']],'cast',refresh);
  mode.id='query-mode';
  const x=el('input',{type:'range',min:'-6',max:'7',step:'.05',value:'-.65',id:'query-x'});
  x.oninput=refresh;
  const radius=el('input',{type:'range',min:'.1',max:'1.1',step:'.05',value:'.65',id:'query-radius'});
  radius.oninput=refresh;
  const stats=names.map((_,i)=>el('output',{id:'query-'+i}));
  const panel=section('Räumliche Abfragen',row('Modus',mode),row('Startpunkt',x),row('Radius / halbe Kante',radius),
    row('Ebenen',layers),row('Trigger einbeziehen',triggers),
    ...names.map((n,i)=>row(n,stats[i])),
    el('p',{},'Treffer und Entfernung zum ersten Kontakt. Pfeile zeigen die Flächennormale. Violette Rahmen markieren Trigger.'));
  const box=(w:number,h:number,d:number)=>new T.BoxGeometry(w,h,d);
  const ball=(r:number)=>new T.SphereGeometry(r,36,24);
  function mesh(geo:T.BufferGeometry,mat:T.Material,x:number,y:number,z:number){
    const m=new T.Mesh(geo,mat);
    m.position.set(x,y,z);
    group.add(m);
    return m;
  }
  const solid=(color:number)=>new T.MeshStandardMaterial({color,roughness:.52});
  const lit=(color:number)=>new T.MeshBasicMaterial({color});
  function badge(i:number,z:number){
    const canvas=document.createElement('canvas');
    canvas.width=480;canvas.height=144;
    const g=canvas.getContext('2d')!;
    g.fillStyle='#111c2c';g.fillRect(0,0,480,144);
    g.fillStyle='#'+colors[i].toString(16);
    g.fillRect(0,0,14,144);
    g.font='bold 54px Arial';g.fillText('0'+(i+1),36,91);
    g.fillStyle='white';g.fillText(names[i].toUpperCase(),139,91);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    mesh(new T.PlaneGeometry(2.6,.78),new T.MeshBasicMaterial({map}),-7.15,.12,z).rotation.x=-Math.PI/2;
  }
  function draw(list:SandboxEntity[]){
    entities=list;
    clear(group);
    group.add(new T.HemisphereLight(0xfffaff,0x9fc1e4,1.7));
    const overlap=mode.value==='overlap';
    const start=overlap?Number(x.value):-5.6;
    x.title=start.toFixed(2)+' m';
    x.disabled=!overlap;
    const r=Number(radius.value);
    radius.title=r.toFixed(2)+' m';
    const requests=QUERY_LANES.map((z,i):SpatialQuery=>{
      const base={origin:[start,.75,z] as const,direction:[1,0,0] as const,range:overlap?0:13,
        layers:Number(layers.value),triggers:triggers.checked};
      if(i===0)return {...base,kind:'ray'};
      return i===1?{...base,kind:'sphere',radius:r}:{...base,kind:'box',half:[r,r,r]};
    });
    const results=batch.run(raw,memory,requests);
    const hitIds=new Set(results.flat().map(h=>h.id));
    QUERY_TARGETS.forEach((t,i)=>{
      const hit=hitIds.has(list[i].id);
      const color=hit?colors[Math.floor(i/4)]:0x52667c;
      const m=mesh(t.shape==='box'?box(1.5,1.5,1.5):ball(.75),solid(color),t.x,.75,t.z);
      m.castShadow=true;
      if(t.trigger){
        m.material.transparent=true;m.material.opacity=hit ? .35 : .1;
        const frame=new T.LineSegments(new T.EdgesGeometry(m.geometry),new T.LineBasicMaterial({color:0xdd95ff}));
        m.add(frame);
      }
    });
    QUERY_LANES.forEach((z,i)=>{
      const hits=results[i],color=colors[i];
      stats[i].textContent=hits.length+(hits.length?' · '+hits[0].distance.toFixed(2)+' m':'');
      mesh(box(17.6,.12,3.43),solid(0x172437),0,-.01,z).receiveShadow=true;
      mesh(box(17.4,.02,.025),lit(color),0,.06,z+1.66);
      badge(i,z);
      for(let j=0;j<=26;j++)mesh(box(.025,.01,j%2 ? .09 : .22),lit(0x8094ac),-5.6+j*.5,.06,z+1.4);
      if(!overlap)mesh(box(13,.035,.035),lit(color),.9,.75,z);
      if(i===0)mesh(ball(.115),lit(color),start,.75,z);
      else {
        const ghost=new T.MeshBasicMaterial({color,transparent:true,opacity:.22,depthWrite:false});
        const shape=mesh(i===1?ball(r):box(2*r,2*r,2*r),ghost,start,.75,z);
        if(i===2){
          const outline=new T.LineSegments(new T.EdgesGeometry(shape.geometry),new T.LineBasicMaterial({color}));
          outline.position.set(start,.75,z);group.add(outline);
        }else for(let k=0;k<3;k++){
          const ring=mesh(new T.TorusGeometry(r,.014,8,64),lit(color),start,.75,z);
          ring.rotation.set(k===1?Math.PI/2:0,k===2?Math.PI/2:0,0);
        }
        if(!overlap)for(const dz of [-r,r]){
          mesh(box(13,.012,.018),lit(color),.9,.75,z+dz);
        }
      }
      for(const h of hits){
        const p=new T.Vector3(...h.point);
        const n=new T.Vector3(...h.normal);
        const dot=mesh(ball(.105),lit(0xffffff),...h.point);
        dot.material.depthTest=false;dot.renderOrder=5;
        const arrow=new T.ArrowHelper(n,p,.88,0xffffff,.25,.19);
        for(const a of [arrow.line,arrow.cone]){
          a.material=(a.material as T.Material).clone();
          a.material.depthTest=false;a.renderOrder=6;
          a.geometry=a.geometry.clone();
        }
        group.add(arrow);
      }
    });
  }
  return {panel,draw,dispose(){clear(group);group.removeFromParent();}};
}
