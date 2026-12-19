// Physics sandbox scenarios, renderer-free: the playground scene, the Node
// tests and `benchmark_run --suite physics` build exactly the same worlds.
// The physics itself lives in Rust (engine-core::physics).

import { setTerrain, type TerrainRaw, type TerrainHeights, addStatics, fitCar, VEHICLE_COLLIDER, VEHICLE_SPAN, type CollisionRaw } from './collision.ts';
import {attachJoint,type JointRaw,type JointSpec} from './joints.ts';
import { MATERIALS } from './materials.ts';
import { characterArray } from './character.ts';

export const CONTROL_TARGET = { foot:1<<12, car:1<<13 } as const;

export const BODY_KIND = { dynamic: 0, kinematic: 1, static: 2 } as const;
/** Floats per event in the export: kind a b impulse nx ny nz 0. */
export const EVENT_STRIDE = 8;
export const EVENT_KIND = ['begin', 'end', 'trigger-enter', 'trigger-exit'] as const;

export const BREAK_MATERIALS = {
  glass: { label:'Glas', mass:6, limit:16, color:0x82faff, depthRatio:.2 },
  wood: { label:'Holz', mass:12, limit:54, color:0xffae51, depthRatio:1 },
  concrete: { label:'Beton', mass:60, limit:320, color:0xb8bfd0, depthRatio:1 },
} as const;
export type BreakMaterial = keyof typeof BREAK_MATERIALS;

export interface PhysicsRaw extends CollisionRaw,JointRaw,TerrainRaw {
  set_angular_velocity(id:number,x:number,y:number,z:number):boolean;
  fit_boxes(id:number, parts:Float32Array):Float32Array;
  trace_contacts(on:boolean):void;
  set_material_rules(friction:number,bounce:number):boolean;
  sync_contacts():number;
  contacts_ptr():number;
  set_static_material(id:number,friction:number,restitution:number):boolean;
  start_patrol(player:number,x:number,z:number,posts:Float32Array):boolean;
  add_observer(id:number,eyeHeight:number,range:number,fovDegrees:number):boolean;
  set_breakable(id:number,limit:number):boolean;
  sync_breaks(seen:number):number;
  breaks_ptr():number;
  spawn_character(x:number,y:number,z:number,yaw:number,config:Float32Array):number;
  set_collider_obb(id:number, data:Float32Array):boolean;
  spawn(x: number, y: number, z: number, scale: number): number;
  spawn_vehicle(x: number, y: number, z: number, yaw: number): number;
  set_velocity(id: number, x: number, y: number, z: number): boolean;
  set_collider_sphere(id: number, radius: number, restitution: number, planar: boolean): boolean;
  set_collider_aabb(id: number, hx: number, hy: number, hz: number, restitution: number, planar: boolean): boolean;
  set_collider_span(id: number, base: number, step: number, height: number): boolean;
  set_body(id: number, kind: number, mass: number, friction: number, restitution: number, gravityScale: number, damping: number): boolean;
  set_body_filter(id: number, layer: number, mask: number, trigger: boolean): boolean;
  set_gravity(x: number, y: number, z: number): boolean;
  set_motion_options(slopes:boolean,sleep:boolean):void;
  sync_events(): number;
  events_ptr(): number;
}

export interface BodyOptions {
  kind?: number;
  mass?: number;
  friction?: number;
  restitution?: number;
  gravityScale?: number;
  damping?: number;
}

export interface SandboxEntity {
  material?: BreakMaterial;
  fragment?: boolean;
  mass?: number;
  id: number;
  shape: 'sphere' | 'box' | 'car';
  /** Diameter (sphere) or edge length (box). */
  size: number;
  /** Heading for unpowered cars (they are not vehicles, so not exported as rotation). */
  yaw?: number;
}

export interface Sandbox {
  terrain?:TerrainHeights;
  rig?:{loads:number[];mounts:number[]};
  lab?:{frame:number;center:Float32Array;parts:Float32Array;edge:number;through:number;strike:number;drops:number[];rotor:number};
  observer?:number;
  passages?:{crate:number;vehicle:number;gate:number};
  distraction?:number;
  actor?: number;
  entities: SandboxEntity[];
  /** Drivable vehicle with a body (if the scenario has one). */
  car: number;
  halfExtent: number;
  note: string;
}

export const SANDBOX_SCENARIOS = {
  terrain: 'Physik · Geländeabfragen',
  camera: 'Kamera · Hindernisse',
  queries: 'Physik · Räumliche Abfragen',
  joints: 'Physik · Gelenke und Seile',
  lab: 'Physik · Kontaktprüfstand',
  navigation: 'Dynamische Wege · Drei Durchgänge',
  stealth: 'Schleichparcours · Drei Wachen',
  perception: 'KI · Sicht und Gehör',
  wall: 'Kistenwand · 240 Kisten',
  load: 'Lasttest · 100 bis 5.000 Körper',
  yard: 'Interaktionsparcours',
  fracture: 'Bruchtest · Glas, Holz und Beton',
  interaction: 'Impulsparcours',
  stacks: 'Stapel und Reibung',
  materials: 'Falltest von links nach rechts · Sand, Holz, Metall',
  'pit-10': '10 Kugeln fallen in eine Grube',
  'pit-100': '100 Kugeln fallen in eine Grube',
  'pit-1000': '1000 Kugeln fallen in eine Grube',
  'head-on': 'Frontal: zwei Fahrzeuge, gleiche Masse',
  masses: 'Frontal: 800 kg gegen 2400 kg',
  'side-impact': 'Seitenaufprall Fahrzeug gegen Fahrzeug',
  pileup: 'Massenkarambolage: 8 Fahrzeuge',
  'high-speed': 'Kugel mit 300 m/s gegen 10-cm-Wand',
  resting: 'Ruhende Kugeln und Kistenstapel',
} as const;
export type SandboxScenario = keyof typeof SANDBOX_SCENARIOS;

type V3 = [number, number, number];

/** Spawns a dynamic sphere or box with collider and body. Returns its id. */
export function spawnBody(raw: PhysicsRaw, shape: 'sphere' | 'box', p: V3, size: number, v: V3 = [0, 0, 0], body: BodyOptions = {}): number {
  const id = raw.spawn(p[0], p[1], p[2], size);
  if (shape === 'sphere') raw.set_collider_sphere(id, size / 2, 0, false);
  else raw.set_collider_aabb(id, size / 2, size / 2, size / 2, 0, false);
  raw.set_body(id, body.kind ?? BODY_KIND.dynamic, body.mass ?? 1, body.friction ?? 0.5, body.restitution ?? 0.2, body.gravityScale ?? 1, body.damping ?? 0);
  raw.set_velocity(id, ...v);
  return id;
}

/**
 * Car body: planar collider, the racing span, a body without gravity.
 * `powered` cars are engine vehicles (they all read the one engine input);
 * unpowered cars are plain bodies with rolling damping (parked/coasting).
 */
export function spawnCarBody(raw: PhysicsRaw, x: number, z: number, yaw: number, mass = 1200, powered = true): number {
  const id = powered ? raw.spawn_vehicle(x, 0.5, z, yaw) : raw.spawn(x, 0.5, z, 1);
  raw.set_collider_sphere(id, VEHICLE_COLLIDER.radius, VEHICLE_COLLIDER.restitution, true);
  raw.set_collider_span(id, VEHICLE_SPAN.base, VEHICLE_SPAN.step, VEHICLE_SPAN.height);
  fitCar(raw,id,yaw);
  raw.set_body(id, BODY_KIND.dynamic, mass, 0.5, 0.2, 0, powered ? 0 : 0.4);
  return id;
}

function floorAndWalls(raw: PhysicsRaw, half: number): void {
  addStatics(raw, [
    { kind: 'box', center: [0, -0.5, 0], half: [half, 0.5, half] },
    { kind: 'box', center: [0, 1.5, half], half: [half, 1.5, 0.5] },
    { kind: 'box', center: [0, 1.5, -half], half: [half, 1.5, 0.5] },
    { kind: 'box', center: [half, 1.5, 0], half: [0.5, 1.5, half] },
    { kind: 'box', center: [-half, 1.5, 0], half: [0.5, 1.5, half] },
  ]);
}

export const QUERY_LANES=[-3.6,0,3.6] as const;
export const QUERY_TARGETS=QUERY_LANES.flatMap(z=>[
  {x:-3.6,z,shape:'box',layer:2,trigger:false},
  {x:-.65,z:z+.87,shape:'sphere',layer:4,trigger:false},
  {x:2.55,z:z-.26,shape:'box',layer:2,trigger:true},
  {x:5.7,z:z-.32,shape:'sphere',layer:4,trigger:false},
] as const);

/** Builds a scenario into an empty engine (deterministic: same ids, same hash). */
export const LOAD_COUNTS=[100,500,1000,5000] as const;
export interface LoadSettings { count:typeof LOAD_COUNTS[number]; mode:'moving'|'rest'|'contacts' }

export function buildSandbox(raw: PhysicsRaw, scenario: SandboxScenario, load:LoadSettings={count:500,mode:'moving'}): Sandbox {
  const entities: SandboxEntity[] = [];
  const add = (id: number, shape: SandboxEntity['shape'], size: number, yaw?: number) => (entities.push({ id, shape, size, yaw }), id);
  const parked = (x: number, z: number, yaw: number, mass = 1200) => add(spawnCarBody(raw, x, z, yaw, mass, false), 'car', 0, yaw);
  raw.set_gravity(0, -9.81, 0);
  let car = 0;
  let half = 30;
  if(scenario==='terrain'){
    // Diagnostic heightfield, shared by the collision grid and the debug mesh.
    const nx=19,nz=9;
    const heights=new Float32Array(nx*nz),holes=new Uint8Array((nx-1)*(nz-1));
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const x=i-9,z=j-4;
      heights[j*nx+i]=x < -3 ? .5+(x+9)*.35:x<=3?2.6+Math.max(0,2.1-.7*Math.abs(x)-.35*Math.abs(z)):2.6;
      if(x>=4 && x<7 && z>=-2 && z<1)holes[j*(nx-1)+i]=1;
    }
    const terrain:TerrainHeights={nx,nz,cell:1,origin:[-9,-4],heights,holes};
    setTerrain(raw,terrain);
    return {entities,car,halfExtent:13,terrain,note:SANDBOX_SCENARIOS.terrain};
  }
  if(scenario==='camera'){
    half=14;
    car=parked(0,3.5,0);
    // A sliding barrier clears the camera path under core damping.
    add(spawnBody(raw,'box',[0,1.6,-1.6],3.2,[1.65,0,0],
      {gravityScale:0,damping:.35}),'box',3.2);
    addStatics(raw,[
      {kind:'box',center:[0,-.5,0],half:[half,.5,half]},
      {kind:'box',center:[-3,2,0],half:[.18,2,7.6]},
      {kind:'box',center:[0,2,-7.6],half:[3.18,2,.18]},
    ]);
    return {entities,car,halfExtent:half,note:SANDBOX_SCENARIOS.camera};
  }
  if(scenario==='queries'){
    half=11;
    for(const t of QUERY_TARGETS){
      const id=add(spawnBody(raw,t.shape,[t.x,.75,t.z],1.5,[0,0,0],{kind:BODY_KIND.static}),t.shape,1.5);
      raw.set_body_filter(id,t.layer,0xffffffff,t.trigger);
    }
    return {entities,car,halfExtent:half,note:SANDBOX_SCENARIOS.queries};
  }
  if(scenario==='joints'){
    half=11;
    addStatics(raw,[{kind:'box',center:[0,-.5,0],half:[half,.5,half]}]);
    const loads:number[]=[],mounts:number[]=[];
    for(const [i,x] of [-6,-2,2,6].entries()){
      const a=add(spawnBody(raw,'box',[x,5.6,0],.46,[0,0,0],{kind:BODY_KIND.static}),'box',.46);
      const shape=i<2?'box':'sphere';
      const b=add(spawnBody(raw,shape,[x,i===2?4.3:3,0],1.08,[0,0,0],{mass:3,restitution:.15,damping:.04}),shape,1.08);
      if(i<2)raw.set_collider_obb(b,new Float32Array([.54,.54,.54,0,0,0,1]));
      const specs:JointSpec[]=[
        {a,b,kind:'fixed',localB:[0,2.6,0]},
        {a,b,kind:'hinge',localB:[0,2.6,0],axis:[0,0,1],min:-Math.PI/4,max:Math.PI/4},
        {a,b,kind:'spring',rest:2.1,stiffness:55,damping:4},
        {a,b,kind:'rope',max:2.6,breakForce:160},
      ];
      attachJoint(raw,specs[i]);
      if(i===1){raw.set_velocity(b,4.6,0,0);raw.set_angular_velocity(b,0,0,4.6/2.6);}
      if(i===3)raw.set_velocity(b,-3,0,0);
      loads.push(b);mounts.push(a);
    }
    return {entities,car,halfExtent:half,rig:{loads,mounts},note:SANDBOX_SCENARIOS.joints};
  }
  if(scenario==='lab'){
    half=10;
    floorAndWalls(raw,half);
    raw.set_motion_options(false,true);
    raw.trace_contacts(true);
    // Two feet and a lintel. The left foot carries three times the right one's mass.
    const parts=new Float32Array([
      -2,1.2,0, .35,1.2,.45, 3,
       2,1.2,0, .35,1.2,.45, 1,
       0,2.7,0, 2.35,.3,.45, 2,
    ]);
    const frame=spawnBody(raw,'box',[0,0,0],1,[0,0,0],{mass:36,friction:.65,restitution:0});
    const center=raw.fit_boxes(frame,parts);
    if(center.length!==3) throw Error('Invalid compound');
    const roll=(x:number,z:number)=>add(spawnBody(raw,'sphere',[x,.5,z],1,[0,0,-8],{mass:5,friction:.15,restitution:.12}),'sphere',1);
    const through=roll(0,4);
    const strike=roll(2,7);
    // Only the edge of this fast cube crosses the thin wall.
    raw.add_static_box(5.6,1,-2.7,.5,1,.01,0);
    const edge=add(spawnBody(raw,'box',[5,1,2],.4,[0,0,-1800],{restitution:0,gravityScale:0}),'box',.4);
    // At 60 Hz the bar would turn 90 degrees in one tick, missing the post at both endpoints.
    raw.add_static_box(-3.75,1,-4.25,.04,1,.04,0);
    const rotor=spawnBody(raw,'box',[-5,1,-3],1,[0,0,0],{gravityScale:0,restitution:0});
    raw.set_collider_obb(rotor,new Float32Array([2,.15,.1,0,0,0,1]));
    raw.set_angular_velocity(rotor,0,30*Math.PI,0);
    const drops=[-5,5].map((x,i)=>{
      const pad=raw.add_static_box(x,.1,5,1.3,.1,1.3,0);
      if(!raw.set_static_material(pad,i?.9:.15,i?.85:0)) throw Error('Invalid surface');
      return add(spawnBody(raw,'sphere',[x,4,5],1,[0,0,0],{restitution:0}),'sphere',1);
    });
    return {entities,actor:undefined,car,halfExtent:half,lab:{frame,center,parts,edge,through,strike,drops,rotor},note:SANDBOX_SCENARIOS.lab};
  }
  if (scenario==='navigation') {
    half=15;
    floorAndWalls(raw,half);
    raw.set_motion_options(false,true);
    for(const [a,b] of [[-15,-9.25],[-6.75,-1.25],[1.25,2.75],[5.25,15]]) {
      addStatics(raw,[{kind:'box',center:[0,1.3,(a+b)/2],half:[.65,1.3,(b-a)/2]}]);
    }
    const actor=raw.spawn_character(-12,0,12,Math.PI,characterArray());
    const crate=add(spawnBody(raw,'box',[3.8,.9,4],1.8,[0,0,0],{mass:24,restitution:0}),'box',1.8);
    const gate=spawnBody(raw,'box',[0,.9,0],1.8,[0,0,0],{mass:12,restitution:0});
    if(!raw.set_collider_obb(gate,new Float32Array([.9,.9,.9,0,0,0,1])) || !raw.set_breakable(gate,BREAK_MATERIALS.wood.limit))
      throw Error('Cannot build passage');
    entities.push({id:gate,shape:'box',material:'wood',size:1.8,mass:12});
    const vehicle=parked(-5,-8,Math.PI/2);
    raw.set_body(vehicle,BODY_KIND.dynamic,1200,.5,0,0,2);
    const posts=[];
    for(const [x,z,end] of [[-11,4,11],[11,-8,-10],[11,-4,4]]) {
      const id=raw.spawn_character(x,0,z,-Math.sign(x)*Math.PI/2,characterArray({walk_speed:2.2,run_speed:5.6}));
      posts.push(id,end,z);
    }
    if(!raw.start_patrol(actor,12,12,new Float32Array(posts))) throw Error('Cannot start guard patrol');
    return {entities,actor,car,passages:{crate,vehicle,gate},halfExtent:half,note:SANDBOX_SCENARIOS.navigation};
  }
  if (scenario==='stealth') {
    half=15;
    floorAndWalls(raw,half);
    raw.set_motion_options(false,true);
    // Three clear patrol lanes, with cover between them.
    for (const [x,z,n] of [[-5.6,9,5],[4,9,3],[-7,3,3],[1,3,3],[8,3,2],[-9,-3,2],[-2,-3,3],[6,-3,3],[-6,-9,3],[3,-9,3]]) {
      for (let i=0;i<n;i++) for(let layer=0;layer<2;layer++) {
        addStatics(raw,[{kind:'box',center:[x+(i-(n-1)/2)*1.4,.7+layer*1.4,z],half:[.7,.7,.7]}]);
      }
    }
    const actor=raw.spawn_character(0,0,12,Math.PI,characterArray());
    const distraction=add(spawnBody(raw,'sphere',[-7,.4,5],.8,[0,0,0],{mass:3,restitution:0,damping:.45}),'sphere',.8);
    const posts=[];
    for(const [x,z] of [[-8,6],[8,0],[-8,-6]]) {
      const id=raw.spawn_character(x,0,z,-Math.sign(x)*Math.PI/2,characterArray({walk_speed:2.2,run_speed:5.6}));
      posts.push(id,-x,z);
    }
    if (!raw.start_patrol(actor,0,-12,new Float32Array(posts))) throw Error('Cannot start guard patrol');
    return {entities,actor,car,distraction,halfExtent:half,note:SANDBOX_SCENARIOS.stealth};
  } else if (scenario==='perception') {
    half=15;
    floorAndWalls(raw,half);
    raw.set_motion_options(false,true);
    addStatics(raw,[
      {kind:'box',center:[-5.6,.8,-3.3],half:[1.6,.8,.25]},
      {kind:'box',center:[8.8,1.3,1.5],half:[.35,1.3,3]},
    ]);
    const actor=raw.spawn_character(0,0,6,Math.PI,characterArray());
    car=add(spawnCarBody(raw,4.6,9,Math.PI),'car',0);
    const distraction=add(spawnBody(raw,'sphere',[-5.6,.45,1.5],.9,[0,0,0],{mass:3,restitution:.35}),'sphere',.9);
    for(let i=-2;i<=5;i++) for(let j=0;j<2;j++) {
      const id=spawnBody(raw,'box',[i*1.3,.65+1.3*j,0],1.3,[0,0,0],{mass:12,restitution:.05,friction:.58,damping:.12});
      if (!raw.set_collider_obb(id,new Float32Array([.65,.65,.65,0,0,0,1])) || !raw.set_breakable(id,BREAK_MATERIALS.wood.limit))
        throw Error('Cannot build observer cover');
      entities.push({id,shape:'box',material:'wood',size:1.3,mass:12});
    }
    const observer=raw.spawn(0,.85,-6,1);
    if (!raw.set_collider_aabb(observer,.31,.85,.31,0,false) ||
        !raw.set_body(observer,BODY_KIND.static,0,.5,0,0,0) ||
        !raw.add_observer(observer,.77,15,104)) throw Error('Cannot register observer');
    return {entities,actor,car,observer,distraction,halfExtent:half,note:SANDBOX_SCENARIOS.perception};
  } else if (scenario==='wall') {
    half=24;
    floorAndWalls(raw,half);
    raw.set_motion_options(false,true);
    car=add(spawnCarBody(raw,0,14,Math.PI),'car',0);
    const shape=new Float32Array([.45,.45,.45,0,0,0,1]);
    for(let i=0;i<40;i++) for(let j=0;j<6;j++) {
      const x=(i-19.5)*.94;
      const id=spawnBody(raw,'box',[x,.45+j*.9,0],.9,[0,0,0],{mass:12,friction:.62,restitution:.04,damping:.15});
      const target=Math.abs(x)<2 && j<4;
      if (!raw.set_collider_obb(id,shape) || (target && !raw.set_breakable(id,BREAK_MATERIALS.wood.limit)))
        throw Error('Cannot build crate wall');
      entities.push({id,shape:'box',size:.9,...(target?{material:'wood' as const,mass:12}:{})});
    }
  } else if (scenario==='load' && load.mode!=='moving') {
    raw.set_motion_options(false,true);
    const side=Math.ceil(Math.sqrt(load.count));
    const gap=load.mode==='contacts'?.99:1.2;
    half=Math.ceil(side*gap/2)+4;
    floorAndWalls(raw,half);
    for(let i=0;i<load.count;i++) {
      const x=(i%side-(side-1)/2)*gap, z=(Math.floor(i/side)-(side-1)/2)*gap;
      add(spawnBody(raw,'box',[x,.5,z],1,[0,0,0],{restitution:0}),'box',1);
    }
  } else if (scenario === 'fracture') {
    half=15;
    floorAndWalls(raw,half);
    // Catch fast fragments above the visible parapets.
    addStatics(raw,[
      {kind:'box',center:[0,12.5,0],half:[half,.5,half]},
      ...[-half,half].flatMap(x=>[
        {kind:'box' as const,center:[x,7.5,0] as V3,half:[.5,4.5,half] as V3},
        {kind:'box' as const,center:[0,7.5,x] as V3,half:[half,4.5,.5] as V3},
      ]),
    ]);
    raw.set_motion_options(false,true);
    const actor=raw.spawn_character(-3.6,0,6,Math.PI,characterArray());
    car=add(spawnCarBody(raw,3.6,9,Math.PI),'car',0);
    function block(material:BreakMaterial,x:number,z:number,level=0) {
      const {mass,limit,depthRatio}=BREAK_MATERIALS[material];
      const id=spawnBody(raw,'box',[x,.65+level*1.3,z],1.3,[0,0,0],{mass,friction:.58,restitution:.1,damping:.12});
      if (!raw.set_collider_obb(id,new Float32Array([.65,.65,.65*depthRatio,0,0,0,1])) || !raw.set_breakable(id,limit))
        throw Error('Cannot register breakable box');
      entities.push({id,shape:'box',size:1.3,mass,material});
    }
    for (const x of [-1.34,0,1.34]) {
      for (const level of [0,1]) {
        block('glass',x-3.6,1,level);
        block('wood',x+3.6,0,level);
      }
      block('concrete',x+3.6,-7);
    }
    return {entities,actor,car,halfExtent:half,note:SANDBOX_SCENARIOS.fracture};
  } else if (scenario === 'yard') {
    half=15;
    floorAndWalls(raw,half);
    raw.set_motion_options(false,true);
    const actor=raw.spawn_character(-3.6,0,6,Math.PI,characterArray());
    car=add(spawnCarBody(raw,3.6,8,Math.PI),'car',0);
    for (const [x,z,mass] of [[-3.32,1,6],[-6,1,60],[-1,1,240],[3.95,0,60],[1.8,-4,6],[3.6,-4,60],[5.4,-4,240]]) {
      const id=spawnBody(raw,'box',[x,.65,z],1.3,[0,0,0],{mass,friction:.46,restitution:.08,damping:.08});
      raw.set_collider_obb(id,new Float32Array([.65,.65,.65,0,0,0,1]));
      entities.push({id,shape:'box',size:1.3,mass});
    }
    return {entities,actor,car,halfExtent:half,note:SANDBOX_SCENARIOS.yard};
  } else if (scenario === 'stacks') {
    half=11;
    floorAndWalls(raw,half);
    raw.set_motion_options(false,true);
    const shape=new Float32Array([.6,.6,.6,0,0,0,1]);
    function crate(p:V3,mass:number,friction:number,speed=0) {
      const id=spawnBody(raw,'box',p,1.2,[speed,0,0],{mass,friction,restitution:0,damping:0});
      raw.set_collider_obb(id,shape);
      entities.push({id,shape:'box',size:1.2,mass});
    }
    for (const [i,masses] of [[6,6,6,6],[18,6,6,2],[2,6,6,18]].entries()) {
      masses.forEach((mass,j)=>crate([(i-1)*4,.6+j*1.2,-2],mass,.65));
    }
    crate([-5,.6,3],6,.15,4);
    crate([-5,.6,5],6,.8,4);
  } else if (scenario === 'interaction') {
    half=13;
    raw.set_motion_options(false,true);
    floorAndWalls(raw,half);
    const angle=Math.PI/10;
    addStatics(raw,[{kind:'obb',center:[-5,1.05,-3],half:[2,.2,4],
      rotation:[Math.sin(angle/2),0,0,Math.cos(angle/2)]}]);
    for (const x of [-5.8,-4.2]) {
      add(spawnBody(raw,'sphere',[x,3.2,-6],1.3,[0,0,1],{mass:3,friction:.35}),'sphere',1.3);
    }
    const shape=new Float32Array([.75,.75,.75,0,0,0,1]);
    for (const z of [0,3,6]) {
      for (const [i,mass] of [2,6,18].entries()) {
        const id=spawnBody(raw,'box',[(i-1)*2.5,.76,z],1.5,[0,0,0],{mass,friction:.55,restitution:.15,damping:.12});
        raw.set_collider_obb(id,shape);
        entities.push({id,shape:'box',size:1.5,mass});
      }
    }
    car=add(spawnCarBody(raw,0,-7,0),'car',0);
  } else if (scenario === 'materials') {
    half = 12;
    floorAndWalls(raw, half);
    for (const [i, body] of [MATERIALS.sand, MATERIALS.wood, MATERIALS.metal].entries()) {
      add(spawnBody(raw, 'sphere', [(i - 1) * 3, 6, 0], 1, [0, 0, 0], body), 'sphere', 1);
    }
    car = add(spawnCarBody(raw, 0, -8, 0), 'car', 0);
  } else if (scenario.startsWith('pit-') || scenario==='load') {
    raw.set_motion_options(false,true);
    const n = scenario==='load'?load.count:Number(scenario.slice(4));
    half = Math.max(12, Math.ceil(Math.sqrt(n) * 1.6));
    floorAndWalls(raw, half);
    const side = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      const gx = i % side;
      const gz = Math.floor(i / side);
      const p: V3 = [gx * 2.2 - side * 1.1, 1 + (i % 7) * 0.6, gz * 2.2 - side * 1.1];
      const v: V3 = [((i * 37) % 11) - 5, 0, ((i * 53) % 13) - 6];
      add(spawnBody(raw, i % 5 === 4 ? 'box' : 'sphere', p, 1, v, { friction: 0.6 }), i % 5 === 4 ? 'box' : 'sphere', 1);
    }
    car = add(spawnCarBody(raw, 0, -half + 6, 0), 'car', 0);
  } else if (scenario === 'head-on' || scenario === 'masses') {
    floorAndWalls(raw, half);
    const heavy = scenario === 'masses' ? 2400 : 1200;
    const light = scenario === 'masses' ? 800 : 1200;
    car = add(spawnCarBody(raw, 0, -12, 0, light), 'car', 0);
    const other = parked(0, 12, Math.PI, heavy);
    raw.set_velocity(car, 0, 0, 14);
    raw.set_velocity(other, 0, 0, -14);
  } else if (scenario === 'side-impact') {
    floorAndWalls(raw, half);
    car = add(spawnCarBody(raw, 0, -14, 0), 'car', 0);
    parked(0, 4, Math.PI / 2);
    raw.set_velocity(car, 0, 0, 18);
  } else if (scenario === 'pileup') {
    floorAndWalls(raw, half);
    for (let i = 0; i < 7; i++) parked((i % 2) * 0.6 - 0.3, -4 + i * 4.5, 0);
    car = add(spawnCarBody(raw, 0, -22, 0), 'car', 0);
    raw.set_velocity(car, 0, 0, 25);
  } else if (scenario === 'high-speed') {
    floorAndWalls(raw, half);
    addStatics(raw, [{ kind: 'box', center: [0, 1.5, 10], half: [6, 1.5, 0.05] }]);
    add(spawnBody(raw, 'sphere', [0, 1, -20], 0.4, [0, 0, 300], { restitution: 0.3 }), 'sphere', 0.4);
    car = add(spawnCarBody(raw, -10, -20, 0), 'car', 0);
  } else {
    raw.set_motion_options(false,true);
    floorAndWalls(raw, half);
    for (let i = 0; i < 5; i++) add(spawnBody(raw, 'sphere', [-6 + i * 1.5, 0.5, -4], 1), 'sphere', 1);
    for (let i = 0; i < 4; i++) add(spawnBody(raw, 'box', [4, 0.5 + i, 2], 1, [0, 0, 0], { mass: 10 }), 'box', 1);
    car = add(spawnCarBody(raw, 0, -20, 0), 'car', 0);
  }
  return { entities, car, halfExtent: half, note: SANDBOX_SCENARIOS[scenario] };
}

export interface PhysicsEvent {
  kind: (typeof EVENT_KIND)[number];
  a: number;
  b: number;
  impulse: number;
}

/** Reads the collision events of the last tick (copies; the view is short-lived). */
export function readEvents(raw: PhysicsRaw, memory: WebAssembly.Memory): PhysicsEvent[] {
  const n = raw.sync_events();
  if (n === 0) return [];
  const d = new Float32Array(memory.buffer, raw.events_ptr(), n * EVENT_STRIDE);
  const out: PhysicsEvent[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * EVENT_STRIDE;
    out.push({ kind: EVENT_KIND[d[o]], a: d[o + 1], b: d[o + 2], impulse: d[o + 3] });
  }
  return out;
}
