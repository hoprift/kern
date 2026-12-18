import * as T from 'three';
import type { TyreContact } from '../../engine-runtime/src/tyres.ts';

const SEGMENTS = 1024, DROPS = 512;
function buffer(count: number, stride: number) {
  return new T.BufferAttribute(new Float32Array(count*stride), stride).setUsage(T.DynamicDrawUsage);
}

class Tracks {
  private positions = buffer(SEGMENTS*4,3);
  private colors = buffer(SEGMENTS*4,4);
  private cursor = 0;
  private ends = Array.from({length:4}, () => ({ point:new T.Vector3(), edge:new T.Vector3(), active:false }));
  readonly mesh = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({
    vertexColors:true, transparent:true, depthWrite:false, side:T.DoubleSide,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2, forceSinglePass:true,
  }));

  constructor() {
    const index = new Uint16Array(SEGMENTS*6);
    for (let i=0;i<SEGMENTS;i++) {
      const k = 4*i;
      index.set([k,k+1,k+2,k+2,k+1,k+3],6*i);
    }
    this.mesh.geometry.setIndex(new T.BufferAttribute(index,1));
    this.mesh.geometry.setAttribute('position',this.positions).setAttribute('color',this.colors);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'tyre-tracks';
    this.clear();
  }

  clear() {
    this.cursor = 0;
    this.mesh.geometry.setDrawRange(0,0);
    this.mesh.visible = false;
    for (const end of this.ends) end.active = false;
  }

  append(i: number,c: TyreContact) {
    const end = this.ends[i], p = end.point, e = end.edge;
    if (c.mark < .035) { end.active = false; return; }
    const dx = c.x-p.x, dz = c.z-p.z, length = Math.hypot(dx,dz);
    if (!end.active || length > 4 || Math.abs(c.y-p.y) > 1) {
      end.active = true;
      p.set(c.x,c.y,c.z);
      e.setScalar(0);
      return;
    }
    if (length < .095) return;
    const ex = .135*dz/length, ez = -.135*dx/length;
    if (e.lengthSq() === 0 || ex*e.x+ez*e.z < 0) e.set(ex,0,ez);
    const k = 4*(this.cursor++ % SEGMENTS);
    this.positions.setXYZ(k,p.x-e.x,p.y+.012,p.z-e.z);
    this.positions.setXYZ(k+1,p.x+e.x,p.y+.012,p.z+e.z);
    this.positions.setXYZ(k+2,c.x-ex,c.y+.012,c.z-ez);
    this.positions.setXYZ(k+3,c.x+ex,c.y+.012,c.z+ez);
    for (let j=k;j<k+4;j++) this.colors.setXYZW(j,c.loose ? .085 : .012,c.loose ? .045 : .012,.012,c.mark);
    for (const attr of [this.positions,this.colors]) {
      attr.addUpdateRange(k*attr.itemSize,4*attr.itemSize);
      attr.needsUpdate = true;
    }
    p.set(c.x,c.y,c.z);
    e.set(ex,0,ez);
    this.mesh.geometry.setDrawRange(0,6*Math.min(SEGMENTS,this.cursor));
    this.mesh.visible = true;
  }
}

class Plume {
  private positions = buffer(DROPS,3);
  private colors = buffer(DROPS,4);
  private velocity = new Float32Array(DROPS*3);
  private life = new Float32Array(DROPS);
  private carry = new Float32Array(8);
  private count = 0;
  private seed = 1;
  readonly points = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({
    vertexColors:true, size:.18, transparent:true, depthWrite:false,
  }));

  constructor() {
    this.points.name = 'tyre-spray';
    this.points.frustumCulled = false;
    this.points.geometry.setAttribute('position',this.positions).setAttribute('color',this.colors);
    this.points.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 delta = gl_PointCoord - .5;
        diffuseColor.a *= 1. - smoothstep(.015,.25,dot(delta,delta));
      `);
    };
    this.clear();
  }

  clear() {
    this.count = 0;
    this.seed = 1;
    this.carry.fill(0);
    this.points.visible = false;
    this.points.geometry.setDrawRange(0,0);
  }

  private random() {
    this.seed = (Math.imul(this.seed,1664525)+1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  step(dt:number, wheels:TyreContact[]) {
    const v = this.velocity, p = this.positions, colors = this.colors;
    for (let i=this.count-1;i>=0;i--) {
      const k = i*3;
      if ((this.life[i] -= dt) <= 0) {
        const last = --this.count;
        this.life[i] = this.life[last];
        p.copyAt(i,p,last);
        colors.copyAt(i,colors,last);
        v.copyWithin(k,last*3,last*3+3);
        continue;
      }
      const water = colors.getZ(i) > .5;
      v[k+1] -= (water ? 9.81 : .65)*dt;
      p.setXYZ(i,p.getX(i)+dt*v[k],p.getY(i)+dt*v[k+1],p.getZ(i)+dt*v[k+2]);
      colors.setW(i,Math.min(.7,this.life[i]*1.4));
    }
    for (let j=0;j<8;j++) {
      const c = wheels[j>>1], water = j%2 === 1;
      const rate = water ? c.spray : c.dust;
      if (!rate) { this.carry[j] = 0; continue; }
      this.carry[j] += dt*rate;
      const add = Math.floor(this.carry[j]);
      this.carry[j] -= add;
      for (let n=0;n<add && this.count<DROPS;n++) {
        const i = this.count++, k = i*3;
        p.setXYZ(i,c.x,c.y+.07,c.z);
        v[k] = (this.random()-.5)*3;
        v[k+1] = water ? 1.6+this.random()*1.6 : .4+this.random()*.6;
        v[k+2] = (this.random()-.5)*3;
        this.life[i] = water ? .2*v[k+1] : .65+this.random()*.45;
        if (water) colors.setXYZW(i,.56,.78,1,.65);
        else colors.setXYZW(i,.53,.34,.17,.55);
      }
    }
    this.points.visible = this.count > 0;
    this.points.geometry.setDrawRange(0,this.count);
    if (this.count) for (const attr of [p,colors]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,this.count*attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}

export class TyreEffects {
  private tracks = new Tracks();
  private plume = new Plume();
  private last = -1;
  private previous = new T.Vector3();

  constructor(root: T.Group) {
    root.add(this.tracks.mesh,this.plume.points);
  }

  clear() {
    this.last = -1;
    this.tracks.clear();
    this.plume.clear();
  }

  update(time:number, position:T.Vector3, wheels:TyreContact[], marks:boolean, particles:boolean) {
    if (!marks) this.tracks.clear();
    if (!particles) this.plume.clear();
    const dt = time-this.last;
    if (this.last >= 0 && (dt<0 || dt>.2 || this.previous.distanceToSquared(position)>64)) this.clear();
    if (this.last === time) return;
    if (marks) for (let i=0;i<4;i++) this.tracks.append(i,wheels[i]);
    if (particles && this.last >= 0) this.plume.step(dt,wheels);
    this.previous.copy(position);
    this.last = time;
  }
}
