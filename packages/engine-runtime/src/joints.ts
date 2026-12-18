// Setup and batched readback only. The fixed tick owns every joint reaction.
type V3=readonly [number,number,number];
export type JointSpec = {a:number;b:number;localA?:V3;localB?:V3;breakForce?:number} & (
  {kind:'fixed'} | {kind:'hinge';axis:V3;min:number;max:number} |
  {kind:'spring';rest:number;stiffness:number;damping:number} |
  {kind:'distance';length:number} | {kind:'rope';max:number}
);
export interface JointRaw {
  add_joint(a:number,b:number,kind:number,data:Float32Array):number;
  remove_joint(id:number):boolean;
  sync_joints():number;
  joints_ptr():number;
}
export const JOINT_STRIDE=18;
const kinds={fixed:0,hinge:1,spring:2,distance:3,rope:4};

export function attachJoint(raw:JointRaw,j:JointSpec){
  const d=new Float32Array(12);
  if(j.localA)d.set(j.localA);
  if(j.localB)d.set(j.localB,3);
  switch(j.kind){
    case 'hinge': d.set([...j.axis,j.min,j.max],6);break;
    case 'spring': d.set([j.rest,j.stiffness,j.damping],6);break;
    case 'distance': d[6]=j.length;break;
    case 'rope': d[6]=j.max;break;
  }
  d[11]=j.breakForce??0;
  const id=raw.add_joint(j.a,j.b,kinds[j.kind],d);
  if(!id)throw Error('Invalid joint: '+j.kind);
  return id;
}

/** Borrowed until the next sync or memory growth. Each record contains
 * id, kind, broken, threshold, two world anchors, hinge axis and radians,
 * force on B in newtons (retained on failure), and anchor distance. */
export function jointBuffer(raw:JointRaw,memory:WebAssembly.Memory){
  const n=raw.sync_joints();
  return new Float32Array(memory.buffer,raw.joints_ptr(),n*JOINT_STRIDE);
}
