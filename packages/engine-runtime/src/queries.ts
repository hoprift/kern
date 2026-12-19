type V3=readonly [number,number,number];
export type SpatialQuery={
  origin:V3;
  /** Omit both direction and range for a stationary overlap. */
  direction?:V3;
  range?:number;
  layers?:number;
  triggers?:boolean;
  excludeEntity?:number;
} & ({kind:'ray'}|{kind:'sphere';radius:number}|{kind:'box';half:V3});

export interface QueryRaw {
  query_batch(input:Uint32Array):number;
  query_ptr():number;
}

export interface QueryHit {
  id:number;
  entity:boolean;
  trigger:boolean;
  part:number;
  distance:number;
  point:V3;
  normal:V3;
}

/** Reuse the request buffer. Results are owned and survive WASM memory growth. */
export class SpatialQueries {
  private words=new Uint32Array(0);
  /** Borrowed until the next pack or run on this instance. */
  pack(requests:readonly SpatialQuery[]){
    const size=requests.length*14;
    if(this.words.length<size)this.words=new Uint32Array(size);
    const w=this.words.subarray(0,size);
    const f=new Float32Array(w.buffer);
    w.fill(0);
    requests.forEach((q,i)=>{
      const j=i*14;
      w[j]=q.kind==='ray'?0:q.kind==='sphere'?1:2;
      f.set(q.origin,j+1);
      if(q.direction)f.set(q.direction,j+4);
      f[j+7]=q.range??0;
      if(q.kind==='sphere')f[j+8]=q.radius;
      if(q.kind==='box')f.set(q.half,j+8);
      w[j+11]=q.layers??0xffffffff;
      w[j+12]=Number(q.triggers??false);
      w[j+13]=q.excludeEntity??0;
    });
    return w;
  }
  run(raw:QueryRaw,memory:WebAssembly.Memory,requests:readonly SpatialQuery[]):QueryHit[][]{
    const count=raw.query_batch(this.pack(requests));
    const ids=new Uint32Array(memory.buffer,raw.query_ptr(),count*11);
    const data=new Float32Array(ids.buffer,ids.byteOffset,ids.length);
    const vec=(i:number):V3=>[data[i],data[i+1],data[i+2]];
    const hits:QueryHit[][]=requests.map(()=>[]);
    for(let i=0;i<ids.length;i+=11){
      hits[ids[i]].push({id:ids[i+1],entity:!!(ids[i+2]&1),trigger:!!(ids[i+2]&2),
        part:ids[i+3],distance:data[i+4],point:vec(i+5),normal:vec(i+8)});
    }
    return hits;
  }
}

/** Reproducible probes across the sandbox, with unit directions for debug drawing. */
export function queryRing(count:number):SpatialQuery[]{
  return Array.from({length:count},(_,i):SpatialQuery=>{
    const angle=i*2*Math.PI/count;
    const x=Math.cos(angle),z=Math.sin(angle);
    const origin:V3=[x*5,1.25,z*5];
    const path={origin,direction:[x,0,z] as const,range:24};
    switch(i%4){
      case 0:return {...path,kind:'ray'};
      case 1:return {...path,kind:'sphere',radius:.36};
      case 2:return {...path,kind:'box',half:[.32,.32,.32]};
      default:return {kind:'sphere',origin:[x*12,1.25,z*12],radius:1.6};
    }
  });
}
