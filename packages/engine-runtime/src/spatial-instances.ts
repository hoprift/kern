import type {Plane} from './visibility.ts';

// Stable source indices, compact output lists. Rebuild only when transforms change.
export class SpatialInstances {
  private readonly cells=new Map<number,number>();
  private readonly bounds:Float64Array;
  private readonly depth:Float64Array;
  private readonly order:number[]=[];
  private readonly heads:Int32Array;
  private readonly next:Int32Array;
  private readonly radii:Float64Array;
  private readonly reduced:Uint8Array;
  readonly near:Uint32Array;
  readonly far:Uint32Array;
  nearCount=0;
  farCount=0;
  rejectedCells=0;
  get cellCount(){return this.cells.size;}
  private data:ArrayLike<number>=[];
  constructor(capacity:number){
    this.bounds=new Float64Array(capacity*6);
    this.depth=new Float64Array(capacity);
    this.heads=new Int32Array(capacity);
    this.next=new Int32Array(capacity);
    this.radii=new Float64Array(capacity);
    this.reduced=new Uint8Array(capacity);
    this.near=new Uint32Array(capacity);
    this.far=new Uint32Array(capacity);
  }

  // Column-major TRS matrices and an origin-centred model bounding radius.
  rebuild(data:ArrayLike<number>,count:number,radius:number,cellSize=12){
    if(!Number.isInteger(count)||count<0||count>this.next.length||count*16>data.length||
      !(cellSize>0)||!(radius>0))throw Error('SPATIAL_LAYOUT');
    this.data=data;
    this.cells.clear();
    const b=this.bounds;
    for(let i=0;i<count;i++){
      const j=i*16,x=data[j+12],y=data[j+13],z=data[j+14];
      const r=this.radii[i]=radius*Math.sqrt(Math.max(
        data[j]**2+data[j+1]**2+data[j+2]**2,
        data[j+4]**2+data[j+5]**2+data[j+6]**2,
        data[j+8]**2+data[j+9]**2+data[j+10]**2));
      // Hash collisions merge bounds conservatively, never dropping an item.
      const key=(Math.floor(x/cellSize)<<16)|(Math.floor(z/cellSize)&65535);
      let cell=this.cells.get(key);
      if(cell===undefined){
        cell=this.cells.size;
        this.cells.set(key,cell);
        this.heads[cell]=-1;
        const k=cell*6;
        b[k]=b[k+1]=b[k+2]=Infinity;
        b[k+3]=b[k+4]=b[k+5]=-Infinity;
      }
      const k=cell*6;
      b[k]=Math.min(b[k],x-r);b[k+1]=Math.min(b[k+1],y-r);b[k+2]=Math.min(b[k+2],z-r);
      b[k+3]=Math.max(b[k+3],x+r);b[k+4]=Math.max(b[k+4],y+r);b[k+5]=Math.max(b[k+5],z+r);
      this.next[i]=this.heads[cell];
      this.heads[cell]=i;
    }
  }

  // Normalized planes, camera view matrix and focal length in pixels.
  classify(planes:readonly Plane[],view:ArrayLike<number>,focal:number,lod:boolean){
    this.nearCount=this.farCount=this.rejectedCells=0;
    const b=this.bounds,m=this.data;
    // Visit opaque batches front to back so nearby surfaces can reject fragments early.
    const order=this.order;
    order.length=this.cells.size;
    for(let i=0;i<order.length;i++){
      const k=i*6;
      order[i]=i;
      this.depth[i]=-view[2]*(b[k]+b[k+3])-view[6]*(b[k+1]+b[k+4])-view[10]*(b[k+2]+b[k+5]);
    }
    order.sort((a,b)=>this.depth[a]-this.depth[b]);
    cells:for(const cell of order){
      const k=cell*6;
      let inside=true;
      for(const p of planes){
        const {x,y,z}=p.normal;
        if(x*b[k+(x>0?3:0)]+y*b[k+(y>0?4:1)]+z*b[k+(z>0?5:2)]+p.constant<0){
          this.rejectedCells++;
          continue cells;
        }
        if(x*b[k+(x>0?0:3)]+y*b[k+(y>0?1:4)]+z*b[k+(z>0?2:5)]+p.constant<0)inside=false;
      }
      items:for(let i=this.heads[cell];i!==-1;i=this.next[i]){
        const j=i*16,x=m[j+12],y=m[j+13],z=m[j+14],r=this.radii[i];
        if(!inside)for(const p of planes){
          if(p.normal.x*x+p.normal.y*y+p.normal.z*z+p.constant < -r)continue items;
        }
        const depth=-(view[2]*x+view[6]*y+view[10]*z+view[14]);
        // Keep the previous level between 18 and 22 pixels in diameter.
        if(lod&&depth>r&&2*r*focal<(depth-r)*(this.reduced[i]?22:18)){
          this.reduced[i]=1;
          this.far[this.farCount++]=i;
        }else{
          this.reduced[i]=0;
          this.near[this.nearCount++]=i;
        }
      }
    }
  }
}
