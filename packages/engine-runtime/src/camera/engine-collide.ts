import {SpatialQueries,type QueryHit,type QueryRaw,type SpatialQuery} from '../queries.ts';
import type { CameraCollide,V3 } from './types.ts';

export interface CameraTrace {
  pivot:V3;
  desired:V3;
  radius:number;
  hit?:QueryHit;
}

/** One batch per pose. Heightfields only support ray tests, so keep the
 * centre and four rim samples there. All other targets use swept volume. */
export function spatialCamera(raw:QueryRaw & {readonly has_terrain:boolean},memory:WebAssembly.Memory,
  exclude:()=>number,trace?:CameraTrace,layers=0xffffffff):CameraCollide{
  const batch=new SpatialQueries();
  return (from,to,radius)=>{
    const delta:V3=[to[0]-from[0],to[1]-from[1],to[2]-from[2]];
    const range=Math.hypot(...delta);
    const r=Math.max(0,radius);
    if(trace){
      trace.pivot=[...from];trace.desired=[...to];trace.radius=r;trace.hit=undefined;
    }
    if(range<1e-6)return 1;
    const base={origin:from,direction:delta,range,excludeEntity:exclude(),layers};
    const queries:SpatialQuery[]=[r>0?{...base,kind:'sphere',radius:r}:{...base,kind:'ray'}];
    if(r>0 && raw.has_terrain && (layers&1)){
      const [x,y,z]=delta.map(v=>v/range);
      const h=Math.hypot(x,z);
      const ax=h>1e-8?-z/h:1,az=h>1e-8?x/h:0;
      for(const [a,b] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){
        const k=r*.7;
        queries.push({...base,kind:'ray',layers:1,range:range+r,origin:[
          from[0]+(a*ax+b*y*az)*k,from[1]+b*(z*ax-x*az)*k,from[2]+(a*az-b*y*ax)*k,
        ]});
      }
    }
    const [objects,...ground]=batch.run(raw,memory,queries);
    // A convex obstacle already touching the pivot cannot block a path
    // directed away from its supporting plane.
    let hit=objects.find(h=>h.distance>0 || h.normal[0]*delta[0]+h.normal[1]*delta[1]+h.normal[2]*delta[2]<=0);
    let free=hit?.distance??range;
    for(const samples of ground){
      const terrain=samples.find(h=>!h.entity && h.id===0xffffffff);
      if(terrain && terrain.distance-r<free){hit=terrain;free=terrain.distance-r;}
    }
    if(trace)trace.hit=hit;
    return hit?Math.max(0,free-.005)/range:1;
  };
}

export interface RaycastRaw {
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): Float32Array | number[];
}

/**
 * Line of sight via engine raycasts: the centre ray plus four rays offset
 * by `radius`, so the camera keeps that distance from walls. Returns the
 * free fraction of the segment.
 */
export function engineCollide(raw: RaycastRaw): CameraCollide {
  return (from, to, radius) => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const dz = to[2] - from[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return 1;
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;
    // Two axes perpendicular to the ray.
    let ax = -uz;
    let az = ux;
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    const bx = uy * az;
    const by = uz * ax - ux * az;
    const bz = -uy * ax;
    let best = len + radius;
    const offsets: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [s, t] of offsets) {
      const ox = from[0] + (ax * s + bx * t) * radius * 0.7;
      const oy = from[1] + by * t * radius * 0.7;
      const oz = from[2] + (az * s + bz * t) * radius * 0.7;
      const hit = raw.raycast(ox, oy, oz, ux, uy, uz, len + radius);
      if (hit.length >= 2 && hit[1] < best) best = hit[1];
    }
    return Math.max(0, Math.min(1, (best - radius) / len));
  };
}
