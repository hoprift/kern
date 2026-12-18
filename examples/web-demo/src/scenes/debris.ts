import * as THREE from 'three';
import { BREAK_MATERIALS, type BreakMaterial } from '../../../../packages/engine-runtime/src/physics.ts';

// One reusable instanced batch per surface. Each target reserves eight slots.
export function debrisBatches(root:THREE.Group, crate:THREE.Texture,woodTargets=6) {
  function batch(kind:BreakMaterial,capacity:number) {
    const glass=kind==='glass';
    const material=new THREE.MeshStandardMaterial({
      color:BREAK_MATERIALS[kind].color, map:kind==='wood'?crate:null,
      roughness:glass?.13:.8,metalness:glass?.35:.04,
      transparent:glass,opacity:glass?.66:1,
    });
    const geometry=new THREE.BoxGeometry(1,1,BREAK_MATERIALS[kind].depthRatio);
    if (glass) {
      material.emissive.set(0x086c83);
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=256;
      const c=canvas.getContext('2d')!;
      c.fillStyle='#fff';
      c.fillRect(0,0,256,256);
      c.fillStyle='#64a3ce';
      c.fillRect(6,6,244,244);
      c.fillStyle='#a8e8ff';
      c.beginPath();
      c.moveTo(6,215); c.lineTo(160,6); c.lineTo(201,6); c.lineTo(21,250); c.lineTo(6,250); c.fill();
      material.map=new THREE.CanvasTexture(canvas);
      material.map.colorSpace=THREE.SRGBColorSpace;
    }
    const mesh=new THREE.InstancedMesh(geometry,material,capacity);
    mesh.count=0;
    mesh.frustumCulled=false;
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  }
  const meshes={glass:batch('glass',48),wood:batch('wood',woodTargets*8),concrete:batch('concrete',24)};
  const list=Object.values(meshes);
  const fill=new THREE.HemisphereLight(0xfffaff,0xb9cafa,1.65);
  root.add(fill);
  return {meshes,list,dispose(){
    fill.removeFromParent();
    meshes.glass.material.map?.dispose();
    for(const m of list) {
      m.removeFromParent();
      m.dispose();
      m.geometry.dispose();
      m.material.dispose();
    }
  }};
}
