import * as T from 'three';
import {SpatialInstances} from '../../engine-runtime/src/spatial-instances.ts';
import {reserveInstances} from './instance-manager.ts';

export type DetailMode='full'|'cull'|'auto';

/** Uncoloured, world-space instances. Keep the owned source intact for picking.
 * The caller owns the source material/geometry. This batch owns the optional LOD. */
export class SpatialBatch {
  grid:SpatialInstances;
  readonly near:T.InstancedMesh;
  readonly far:T.InstancedMesh;
  readonly source:T.InstancedMesh;
  private coarse?:T.BufferGeometry;
  private radius:number;
  private version=-1;
  private projection=new T.Matrix4();
  private frustum=new T.Frustum();
  private lastMode?:DetailMode;
  private lastHeight=0;
  private lastShadows=false;
  private lastView=new T.Matrix4();
  savedTriangles=0;
  constructor(source:T.InstancedMesh,radius:number,coarse?:T.BufferGeometry){
    if(!source.parent||source.instanceColor)throw Error('SPATIAL_SOURCE');
    this.source=source;
    this.radius=radius;
    this.coarse=coarse;
    const capacity=source.instanceMatrix.count;
    this.grid=new SpatialInstances(capacity);
    const make=(geometry:T.BufferGeometry)=>{
      const mesh=new T.InstancedMesh(geometry,source.material,capacity);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;
      mesh.receiveShadow=source.receiveShadow;
      mesh.visible=false;
      source.parent!.add(mesh);
      return mesh;
    };
    this.near=make(source.geometry);
    this.near.castShadow=source.castShadow;
    this.far=make(coarse??source.geometry);
  }

  update(camera:T.PerspectiveCamera,height:number,mode:DetailMode,shadows:boolean){
    const src=this.source;
    if(mode==='full'){
      this.lastMode=mode;
      src.visible=true;
      this.near.visible=this.far.visible=false;
      this.savedTriangles=0;
      return;
    }
    src.visible=false;
    this.near.castShadow=src.castShadow;
    if(src.instanceMatrix.count>this.grid.near.length){
      const capacity=src.instanceMatrix.count;
      reserveInstances(this.near,capacity);
      reserveInstances(this.far,capacity);
      this.grid=new SpatialInstances(capacity);
      this.version=-1;
    }
    const grid=this.grid;
    const changed=this.version!==src.instanceMatrix.version;
    if(changed){
      grid.rebuild(src.instanceMatrix.array,src.count,this.radius);
      this.version=src.instanceMatrix.version;
    }
    this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!changed&&this.lastMode===mode&&this.lastHeight===height&&this.lastShadows===shadows&&
        this.lastView.equals(this.projection))return;
    this.lastView.copy(this.projection);
    this.lastMode=mode;
    this.lastHeight=height;
    this.lastShadows=shadows;
    this.frustum.setFromProjectionMatrix(this.projection);
    // Keep a margin for nearby casters just outside the image.
    const cast=shadows&&src.castShadow;
    if(cast)for(const p of this.frustum.planes)p.constant+=8;
    const focal=height*camera.projectionMatrix.elements[5]*.5;
    grid.classify(this.frustum.planes,camera.matrixWorldInverse.elements,focal,mode==='auto'&&(!!this.coarse||cast));
    this.upload(this.near,grid.near,grid.nearCount);
    this.upload(this.far,grid.far,grid.farCount);
    const triangles=(g:T.BufferGeometry)=>(g.index?.count??g.attributes.position.count)/3;
    this.savedTriangles=(src.count-grid.nearCount)*triangles(src.geometry)-grid.farCount*triangles(this.far.geometry);
  }

  private upload(mesh:T.InstancedMesh,indices:Uint32Array,count:number){
    mesh.count=count;
    mesh.visible=count>0;
    if(!count)return;
    const attr=mesh.instanceMatrix,src=this.source.instanceMatrix.array;
    for(let i=0;i<count;i++){
      const offset=indices[i]*16;
      for(let j=0;j<16;j++)attr.array[i*16+j]=src[offset+j];
    }
    attr.clearUpdateRanges();
    attr.addUpdateRange(0,count*16);
    attr.needsUpdate=true;
    mesh.boundingSphere=null;
  }

  dispose(){
    this.source.visible=true;
    for(const mesh of [this.near,this.far]){
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.coarse?.dispose();
  }
}
