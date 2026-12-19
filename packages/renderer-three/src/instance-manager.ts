import * as T from 'three';
import {InstanceSlots} from '../../engine-runtime/src/instance-slots.ts';

const identity=new T.Matrix4();

// The mesh stays attached. Release the old WebGL buffers before replacing attributes.
export function reserveInstances(mesh:T.InstancedMesh,required:number){
  const old=mesh.instanceMatrix;
  if(required<=old.count)return false;
  if(mesh.morphTexture)throw Error('INSTANCE_MORPH');
  const capacity=Math.max(required,64,Math.ceil(old.count*1.5));
  const copy=(attr:T.InstancedBufferAttribute,fill:number)=>{
    const data=new Float32Array(capacity*attr.itemSize);
    if(fill)data.fill(fill);
    data.set(attr.array);
    return new T.InstancedBufferAttribute(data,attr.itemSize).setUsage(attr.usage);
  };
  const matrix=copy(old,0),color=mesh.instanceColor&&copy(mesh.instanceColor,1);
  mesh.dispose();
  mesh.instanceMatrix=matrix;
  mesh.instanceColor=color;
  return true;
}

/** Owns the live prefix of each registered mesh, not its geometry or material.
 * Call flush after structural edits and matrix writes, before culling or rendering. */
export class InstanceManager {
  private readonly slots=new InstanceSlots<T.InstancedMesh>();
  private readonly dirty=new Set<T.InstancedMesh>();

  get(id:number){return this.slots.get(id);}
  pick(hit?:T.Intersection){
    return hit?.instanceId===undefined?0:this.slots.idAt(hit.object as T.InstancedMesh,hit.instanceId);
  }
  add(id:number,mesh:T.InstancedMesh,color?:T.Color){
    const count=this.slots.count(mesh);
    reserveInstances(mesh,count+1);
    const index=this.slots.add(id,mesh);
    mesh.count=index+1;
    if(color)mesh.setColorAt(index,color);
    else if(mesh.instanceColor)mesh.instanceColor.setXYZ(index,1,1,1);
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.setMatrixAt(index,identity);
    this.dirty.add(mesh);
    return index;
  }

  remove(id:number){
    const move=this.slots.remove(id);
    if(!move)return false;
    const {mesh,index,from}=move;
    mesh.count=from;
    if(index!==from){
      mesh.instanceMatrix.array.copyWithin(index*16,from*16,from*16+16);
      if(mesh.instanceColor){
        mesh.instanceColor.array.copyWithin(index*3,from*3,from*3+3);
        mesh.instanceColor.needsUpdate=true;
      }
    }
    this.dirty.add(mesh);
    return true;
  }

  write(id:number,data:Float32Array,offset:number){
    const slot=this.slots.get(id);
    if(!slot)return false;
    const {mesh,index}=slot;
    const dst=mesh.instanceMatrix.array,start=index*16;
    let changed=false;
    for(let k=0;k<16;k++){
      const v=data[offset+k];
      if(dst[start+k]!==v){dst[start+k]=v;changed=true;}
    }
    if(changed)this.dirty.add(mesh);
    return true;
  }

  flush(){
    for(const mesh of this.dirty){
      const attr=mesh.instanceMatrix;
      attr.clearUpdateRanges();
      if(mesh.count)attr.addUpdateRange(0,mesh.count*16);
      attr.needsUpdate=true;
      mesh.boundingBox=mesh.boundingSphere=null;
    }
    this.dirty.clear();
  }

  clear(){
    for(const mesh of this.slots.groups()){
      mesh.count=0;
      this.dirty.add(mesh);
    }
    this.flush();
    this.slots.clear();
  }
}
