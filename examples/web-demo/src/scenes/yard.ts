import * as THREE from 'three';

function paint(size:number,draw:(ctx:CanvasRenderingContext2D)=>void) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  draw(canvas.getContext('2d')!);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

/** Diagnostic lane markings and high-contrast orientation marks for the test crates. */
export function yardMarkings(root:THREE.Group, mode:'yard'|'wall'|'fracture'|'perception'|'stealth'|'navigation') {
  const wall=mode==='wall';
  const surface=paint(2048,c=>{
    c.fillStyle='#37404b';
    c.fillRect(0,0,2048,2048);
    c.strokeStyle='#46505b';
    c.lineWidth=2;
    for(let i=0;i<2048;i+=128) {
      c.strokeRect(i,0,128,2048);
      c.strokeRect(0,i,2048,128);
    }
    if(mode==='navigation'){
      c.textAlign='center';
      c.font='900 58px Arial';
      c.fillStyle='#98aabc';
      c.fillText('K E R N    /    9 3',535,205);
      c.fillStyle='#70ffd2';
      c.fillText('Z I E L',1843,2000);
      for(const [i,z] of [4,0,-8].entries()){
        const y=1024+z*2048/30;
        c.fillStyle=c.strokeStyle=['#65bfea','#ffaf43','#88ddc3'][i];
        c.fillText('0'+(i+1),800,y+19);
        c.fillText('0'+(i+1),1248,y+19);
        c.lineWidth=7;
        for(const x of [870,1074]) c.strokeRect(x,y-78,104,156);
      }
      return;
    }
    if(mode==='stealth') {
      c.textAlign='center';
      c.font='900 48px Arial';
      c.fillStyle='#78ffcc';
      c.fillText('A U S G A N G',1024,95);
      c.fillStyle='#bac9dc';
      c.fillText('K E R N    /    9 2',1024,1975);
      c.setLineDash([25,22]);
      c.strokeStyle='#8291a3';
      c.lineWidth=4;
      for(const z of [-6,0,6]){
        const y=1024+z*2048/30;
        c.beginPath();c.moveTo(478,y);c.lineTo(1570,y);c.stroke();
        c.fillStyle='#94a6b8';c.fillText('0'+(2-z/6),380,y+14);
      }
      return;
    }
    if(mode==='perception') {
      c.textAlign='center';
      c.fillStyle='#99adba';
      c.font='900 83px Arial';
      c.fillText('K E R N    /    9 1',1024,260);
      c.font='bold 34px Arial';
      c.fillText('01   /   WACHE',1024,482);
      c.fillText('02   /   DECKUNG',1024,1190);
      c.strokeStyle='#7d94a4';
      c.lineWidth=4;
      for(const r of [205,410,615,820,1024]){
        c.beginPath();c.arc(1024,614,r,.67,Math.PI-.67);c.stroke();
      }
      return;
    }
    c.fillStyle='#fab449';
    for (const x of [423,1016,1030,1617]) c.fillRect(x,224,6,1600);
    c.fillStyle='#a5b1b8';
    for(let i=0;i<=20;i++){
      const y=1024+(i-10)*2048/30;
      for(const x of [435,1042]) c.fillRect(x,y,i%5===0?62:22,4);
    }
    c.font='bold 48px Arial';
    c.textAlign='center';
    if (wall) {
      c.fillText('240   /   CRASH TEST',1024,1760);
    } else {
      c.fillText('01   /   FOOT',735,1710);
      c.fillText('02   /   DRIVE',1315,1710);
    }
    c.font='900 110px Arial';
    c.fillText(wall?'K E R N    /    9 0':mode==='fracture'?'K E R N    /    8 9':'K E R N    /    8 8',1024,426);
    for(const x of wall?[1024]:[735,1315]){
      c.fillRect(x-190,1420,380,7);
      for(let i=0;i<3;i++){
        c.beginPath();
        c.moveTo(x-54,640+i*33);
        c.lineTo(x,616+i*33);
        c.lineTo(x+54,640+i*33);
        c.strokeStyle='#f8b948';
        c.lineWidth=10;
        c.stroke();
      }
    }
  });
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(30,30),new THREE.MeshStandardMaterial({map:surface,roughness:.82}));
  floor.rotation.x=-Math.PI/2;
  if(wall) floor.scale.setScalar(48/30);
  floor.position.y=.003;
  floor.receiveShadow=true;
  root.add(floor);
  const crate=paint(256,c=>{
    c.fillStyle='#303743';
    c.fillRect(0,0,256,256);
    c.fillStyle='#fff';
    c.fillRect(7,7,242,242);
    c.fillStyle='#444';
    for(const x of [15,229]) for(const y of [15,229]) c.fillRect(x,y,12,12);
    c.strokeStyle='#b9b9b9';
    c.lineWidth=6;
    c.strokeRect(33,33,190,190);
    c.fillStyle='#292e34';
    c.font='bold 45px Arial';
    c.textAlign='center';
    c.fillText('KERN',128,143);
    for(let i=0;i<8;i++) c.fillRect(80+i*13,179,6,11);
  });
  return {crate,dispose(){crate.dispose();surface.dispose();}};
}
