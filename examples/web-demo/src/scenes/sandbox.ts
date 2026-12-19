import * as THREE from 'three';
import { disposeObject, SpatialBatch, type DetailMode } from '@kern/renderer-three';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { syncFractures } from '../../../../packages/engine-runtime/src/fractures.ts';
import { debrisBatches } from './debris.ts';
import { observerView } from './observer.ts';
import {physicsProfile} from './physics-profile.ts';
import {terrainLab} from './terrain-lab.ts';
import {cameraLab} from './camera-lab.ts';
import {queryLab} from './query-lab.ts';
import {jointLab} from './joint-lab.ts';
import {contactLab} from './contact-lab.ts';
import { patrolView } from './patrol.ts';
import { readPatrol } from '../../../../packages/engine-runtime/src/patrol.ts';
import { readPerception } from '../../../../packages/engine-runtime/src/perception.ts';
import { BREAK_MATERIALS, buildSandbox, readEvents, CONTROL_TARGET, LOAD_COUNTS, SANDBOX_SCENARIOS, type LoadSettings, type Sandbox, type SandboxScenario } from '../../../../packages/engine-runtime/src/physics.ts';
import { cameraRelativeInput, CHARACTER_ACTION, readCharacter } from '../../../../packages/engine-runtime/src/character.ts';
import { Figure, MannequinAvatar, loadMannequin, type Avatar } from './character.ts';
import type { InputSample } from '../input.ts';
import { STATIC_KIND, STATIC_STRIDE } from '../../../../packages/engine-runtime/src/collision.ts';
import { staticCollidersDebug } from '../debug-draw.ts';
import { button, el, row, section, selectInput, slider } from '../ui.ts';
import { CarModel } from './racing.ts';
import { yardMarkings } from './yard.ts';
import type { DemoScene, SceneContext, SceneDefinition } from './types.ts';

const crateColors=[0x52d9bb,0xffba57,0xff746b];
const state: { scenario: SandboxScenario } = { scenario: 'interaction' };
const load:LoadSettings={count:1000,mode:'moving'};

export function setSandboxScenario(s: SandboxScenario): void {
  state.scenario = s;
}

/**
 * M10 physics sandbox: dynamic spheres/boxes and car bodies from
 * `buildSandbox` (same worlds as the Node tests and `benchmark_run`).
 * Spheres and boxes are two InstancedMeshes fed from the matrix export.
 */
export const sandboxScene: SceneDefinition = {
  id: 'sandbox',
  label: 'Physik-Sandbox',
  preferredCamera: 'orbit',
  async create(ctx) {
    return new SandboxScene(ctx,['yard','fracture','perception','stealth','navigation'].includes(state.scenario) ? await loadMannequin(ctx) : null);
  },
};

interface Slot {
  mesh: THREE.InstancedMesh | null;
  index: number;
  car: CarModel | null;
  yaw: number;
}

class SandboxScene implements DemoScene {
  readonly engine: EngineBridge;
  private readonly ctx: SceneContext;
  private sandbox!: Sandbox;
  private readonly slots = new Map<number, Slot>();
  private spheres: THREE.InstancedMesh | null = null;
  private boxes: THREE.InstancedMesh | null = null;
  private batches:SpatialBatch[]=[];
  private detail:DetailMode='auto';
  private readonly visibility=el('p',{id:'load-visible'});
  private readonly cars: CarModel[] = [];
  private walls: THREE.Group | null = null;
  private readonly info = el('span');
  private readonly feedback = el('output',{id:'impulse-result'});
  private readonly rest = el('output',{id:'stack-rest'});
  private readonly arrow = new THREE.ArrowHelper(new THREE.Vector3(0,1,0),new THREE.Vector3(),3,0xffed85);
  private readonly zone = new THREE.Mesh(new THREE.SphereGeometry(1,24,12),
    new THREE.MeshBasicMaterial({color:0x74deff,wireframe:true,transparent:true,opacity:.25,depthWrite:false}));
  private strength=36;
  private radius=5;
  private tool='push';
  private readonly log = el('div', { className: 'event-log' });
  private eventCount = 0;
  private lastEventTick=-1;
  private peakImpulse = 0;
  private readonly tmp = new THREE.Matrix4();
  private readonly yawQ = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);

  private avatar?:Avatar;
  private markings?:ReturnType<typeof yardMarkings>;
  private debris?:ReturnType<typeof debrisBatches>;
  private observer?:ReturnType<typeof observerView>;
  private profile?:ReturnType<typeof physicsProfile>;
  private terrainLab?:ReturnType<typeof terrainLab>;
  private cameraLab?:ReturnType<typeof cameraLab>;
  private queries?:ReturnType<typeof queryLab>;
  private rig?:ReturnType<typeof jointLab>;
  private lab?:ReturnType<typeof contactLab>;
  private patrol?:ReturnType<typeof patrolView>;
  private lastDebug=false;
  private broken=0;
  private restingSince?:number;
  private frozen?:Snapshot;
  private readonly report=el('output',{id:'break-result'});
  private driving=false;
  private readonly masses=state.scenario==='yard' ? [6,60,240] : [2,6,18];
  private readonly direction=new THREE.Vector3();
  constructor(ctx: SceneContext,model:Awaited<ReturnType<typeof loadMannequin>>) {
    this.ctx = ctx;
    this.engine = new EngineBridge(ctx.runtime, 0, ctx.tickRate);
    this.arrow.visible=this.zone.visible=false;
    ctx.viewport.root.add(this.arrow,this.zone);
    ctx.settings.append(
      section(
        'Physik-Sandbox',
        row(
          'Szenario',
          selectInput(Object.entries(SANDBOX_SCENARIOS), state.scenario, (v) => {
            state.scenario = v as SandboxScenario;
            ctx.rebuild();
          }),
        ),
        row('Status', this.info),
        el('div', { className: 'buttons' }, button('Kugelregen (+50)', () => this.rain())),
        this.log,
      ),
    );
    if(state.scenario==='terrain'){
      this.terrainLab=terrainLab(ctx.viewport.root,this.engine.raw,ctx.runtime.memory);
      ctx.settings.prepend(this.terrainLab.panel);
    }
    if(state.scenario==='camera'){
      this.cameraLab=cameraLab(ctx,this.engine.raw,()=>this.cameraEntity());
      ctx.settings.prepend(this.cameraLab.panel);
    }
    if(state.scenario==='queries'){
      this.queries=queryLab(ctx.viewport.root,this.engine.raw,ctx.runtime.memory);
      ctx.settings.prepend(this.queries.panel);
    }
    if(state.scenario==='joints'){
      this.rig=jointLab(ctx.viewport.root,this.engine.raw,ctx.runtime.memory);
      ctx.settings.prepend(this.rig.panel);
    }
    if(state.scenario==='lab'){
      this.lab=contactLab(ctx.viewport.root,this.engine.raw,ctx.runtime.memory,()=>this.reset());
      ctx.settings.prepend(this.lab.panel);
    }
    const stacks=state.scenario==='stacks';
    const navigation=state.scenario==='navigation';
    if (state.scenario==='stealth'||state.scenario==='navigation') {
      this.markings=yardMarkings(ctx.viewport.root,state.scenario);
      if(navigation) this.debris=debrisBatches(ctx.viewport.root,this.markings.crate,1);
      this.avatar=model ? new MannequinAvatar(model,ctx,this.engine) : new Figure();
      ctx.viewport.root.add(this.avatar.root);
      this.patrol=patrolView(ctx.viewport.root,()=>this.engine.raw.apply_impulse(this.sandbox.distraction!,0,0,-12),
        navigation ? key=>this.engine.raw.apply_impulse(this.sandbox.passages![key],{crate:-146,vehicle:12000,gate:130}[key],0,0) : undefined);
      ctx.settings.prepend(this.patrol.panel);
    }
    if (state.scenario==='load') {
      const count=selectInput(LOAD_COUNTS.map(n=>[String(n),n.toLocaleString('de-DE')]),String(load.count),value=>{
        load.count=Number(value) as LoadSettings['count'];
        ctx.rebuild();
      });
      count.id='load-count';
      const mode=selectInput([['moving','Kugelregen'],['rest','Ruhe und Aufwecken'],['contacts','Dichtes Raster']],load.mode,value=>{
        load.mode=value as LoadSettings['mode'];
        ctx.rebuild();
      });
      mode.id='load-mode';
      const detail=selectInput([['auto','Sichtfeld + Detailstufen'],['cull','Nur Sichtfeld'],['full','Alle Details']],
        this.detail,value=>{this.detail=value as DetailMode;});
      detail.id='load-detail';
      ctx.settings.append(section('Lasttest',row('Testkörper',count),row('Aufbau',mode),
        row('Darstellung',detail),this.visibility,
        el('p',{},'Beim Kugelregen kommt ein Fahrzeug hinzu. Das dichte Raster erzeugt viele Kontakte im ersten Tick. Mit Klick ruhende Körper anstoßen.')));
    }
    if(state.scenario==='load' || state.scenario==='wall'){
      this.profile=physicsProfile(ctx,()=>this.engine.raw.tick);
      ctx.settings.append(this.profile.panel);
    }
    if (state.scenario==='wall') {
      this.markings=yardMarkings(ctx.viewport.root,'wall');
      this.debris=debrisBatches(ctx.viewport.root,this.markings.crate,16);
      ctx.settings.append(section('Kistenwand',this.report,
        el('p',{},'Play starten und W halten. Die 16 orangefarbenen Holzkisten in der Mitte können brechen. Die übrigen 224 lassen sich verschieben.')));
    }
    if (stacks) ctx.settings.append(section('Stapeltest',
      row('In Ruhe',this.rest),
      el('p',{},'Links gleiche Massen, mittig schwerer Fuß, rechts schwere Spitze. Vorne starten zwei Kisten mit 4 m/s und Reibwerten von 0,15 und 0,8.')));
    const fracture=state.scenario==='fracture';
    const perception=state.scenario==='perception';
    if (state.scenario==='yard' || fracture || perception) {
      this.markings=yardMarkings(ctx.viewport.root,perception?'perception':fracture?'fracture':'yard');
      if (fracture || perception) this.debris=debrisBatches(ctx.viewport.root,this.markings.crate,perception?16:6);
      this.avatar=model ? new MannequinAvatar(model,ctx,this.engine) : new Figure();
      ctx.viewport.root.add(this.avatar.root);
      const target=selectInput([['foot','Figur'],['car','Fahrzeug']],'foot',value=>{
        this.driving=value==='car';
        target.blur();
      });
      target.id='yard-target';
      const legend=fracture
        ? Object.values(BREAK_MATERIALS).map(m=>({color:m.color,text:m.label+' · '+m.limit+' N·s'}))
        : this.masses.map((m,i)=>({color:crateColors[i],text:m+' kg'}));
      const panel=perception?section('Ziele',row('Steuern',target),this.report):section(fracture?'Bruchtest':'Interaktionsparcours',row('Steuern',target),
        el('p',{},fracture
          ? 'Play starten. Mit W ins Glas laufen oder zum Fahrzeug wechseln und den Holzstapel rammen.'
          : 'WASD bewegen · Umschalt sprinten · Leertaste springen oder Handbremse. Triff eine Kiste seitlich, um sie zu drehen.'),
        el('div',{className:'buttons'},...legend.map(({color,text})=>{
          const label=el('span',{},'■ '+text);
          label.style.color='#'+color.toString(16);
          return label;
        })));
      if (fracture) panel.append(this.report);
      ctx.settings.prepend(panel);
      if (perception) {
        this.observer=observerView(ctx.viewport.root,
          ()=>this.engine.raw.apply_impulse(this.sandbox.distraction!,0,0,-30),
          ()=>this.engine.raw.radial_impulse(0,1,0,3.8,170));
        ctx.settings.prepend(this.observer.panel);
      }
    }
    if (state.scenario==='interaction' || stacks || fracture || state.scenario==='wall' || state.scenario==='load') {
      const tools=selectInput([['push','Gezielter Stoß'],['radial','Radialer Impuls'],['inspect','Auswählen']],
        this.tool,v=>{this.tool=v; this.clearImpulse();});
      tools.id='impulse-tool';
      ctx.settings.append(section('Impulse',
        el('p',{},state.scenario==='load' || state.scenario==='wall'?'Für mehrere Treffer den radialen Impuls wählen.':fracture?'Klicke mit 36 N·s auf Holz und dann auf Glas. Mit 120 N·s kannst du mehrere Scheiben radial treffen.':stacks ? 'Play starten, bis alle Kisten ruhen. Eine Kiste anklicken, um den Stapel aufzuwecken.' :
          'Play starten und Kugel oder Kiste anklicken. Ein Stoß am Rand erzeugt Drehung. Mit WASD fahren.'),
        row('Werkzeug',tools),
        row('Impuls (N·s)',slider(this.strength,1,this.debris?480:80,1,v=>this.strength=v)),
        row('Radius (m)',slider(this.radius,1,10,.5,v=>this.radius=v)),
        el('div',{className:'buttons'},...(stacks || state.scenario==='interaction'?['2 kg','6 kg','18 kg']:[]).map((text,i)=>{
          const label=el('span',{},'■ '+text);
          label.style.color='#'+crateColors[i].toString(16);
          return label;
        })),this.feedback));
    }
    this.build();
  }

  private build(): void {
    const raw = this.engine.raw;
    this.sandbox = buildSandbox(raw, state.scenario,load);
    if(this.sandbox.rig)this.rig?.reset(this.sandbox.rig);
    if(this.sandbox.lab) this.lab?.reset(this.sandbox.lab);
    const half = this.sandbox.halfExtent;
    this.ctx.viewport.setGround(half, { color: 0x2a2e36,grid:!this.markings });
    const overview=!!this.lab || state.scenario==='load' || state.scenario==='wall' || !!this.patrol;
    this.ctx.viewport.frame(overview?half:state.scenario==='interaction' || state.scenario==='stacks' || this.avatar ? 11 : state.scenario.startsWith('pit-') ? Math.min(half, 40) : 18);
    if(this.terrainLab && this.sandbox.terrain){
      this.terrainLab.reset(this.sandbox.terrain);
      const v=this.ctx.viewport;
      v.camera.position.set(1,12,Math.max(16,25/v.camera.aspect));
      v.controls.target.set(0,2.9,0);
      v.controls.update();
    }
    if(this.cameraLab){
      const v=this.ctx.viewport;
      v.camera.position.set(Math.max(13,20/v.camera.aspect),7,5);
      v.controls.target.set(0,1.4,0);
      v.controls.update();
      this.cameraLab.reset();
    }
    if(this.queries){
      const v=this.ctx.viewport;
      v.camera.position.set(1,13,Math.max(10,21/v.camera.aspect));
      v.controls.target.set(0,0,0);
      v.controls.update();
      this.queries.draw(this.sandbox.entities);
    }
    if(this.rig){
      const v=this.ctx.viewport;
      v.camera.position.set(1.6,6.3,Math.max(14,22/v.camera.aspect));
      v.controls.target.set(0,3.3,0);
      v.controls.update();
    }
    this.ctx.viewport.debug.add(staticCollidersDebug(this.engine, this.ctx.runtime.memory));
    if (this.walls) {
      this.walls.removeFromParent();
      disposeObject(this.walls);
    }
    this.walls = this.wallMeshes();
    this.ctx.viewport.root.add(this.walls);
    this.broken=0;
    this.indexDebris();
    if(!this.queries)this.rebuildMeshes();
  }

  /** Visible walls from the engine's static export (the floor is the ground plane). */
  private wallMeshes(): THREE.Group {
    const raw = this.engine.raw;
    const n = raw.sync_statics();
    const d = new Float32Array(this.ctx.runtime.memory.buffer, raw.statics_ptr(), n * STATIC_STRIDE);
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: 0x6b7385, roughness: 0.8, transparent: true, opacity: 0.85 });
    if(this.sandbox.passages){material.transparent=false;material.opacity=1;material.color.set(0x435169);}
    const cover=this.patrol && !this.sandbox.passages?new THREE.MeshStandardMaterial({color:0xe9a662,map:this.markings!.crate}):null;
    for (let i = 0; i < n; i++) {
      const o = i * STATIC_STRIDE;
      if (this.debris && d[o+3]>3) continue; // Transparent safety enclosure.
      if ((d[o + 1] !== STATIC_KIND.box && d[o + 1] !== STATIC_KIND.obb) || d[o + 3] < 0) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(d[o + 5] * 2, d[o + 6] * 2, d[o + 7] * 2), cover && d[o+6]<1?cover:material);
      if(this.lab && d[o+3]<1.5){
        mesh.material=new THREE.MeshStandardMaterial({color:d[o+3]>.5?0xff5264:d[o+2]>0?0x55ddb0:0x9eaaca});
      }
      mesh.position.set(d[o + 2], d[o + 3], d[o + 4]);
      mesh.quaternion.set(d[o + 8], d[o + 9], d[o + 10], d[o + 11]);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  private rebuildMeshes(): void {
    this.clearBatches();
    this.restingSince=undefined;
    this.frozen=undefined;
    for (const m of [this.spheres, this.boxes]) {
      if (!m) continue;
      m.removeFromParent();
      disposeObject(m);
    }
    const nS = this.sandbox.entities.filter((e) => e.shape === 'sphere').length;
    const nB = this.sandbox.entities.filter((e) => e.shape === 'box' && !e.material).length;
    const make = (geo: THREE.BufferGeometry, n: number, color: number) => {
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), Math.max(1, n));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = n <= 1000;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = n;
      this.ctx.viewport.root.add(mesh);
      return mesh;
    };
    // Instance matrices carry the entity scale = diameter / edge length.
    this.spheres = make(new THREE.SphereGeometry(0.5, 16, 10), nS, 0x5aa9ff);
    this.boxes = make(new THREE.BoxGeometry(1, 1, 1), nB, 0xd9a441);
    if(state.scenario==='load'){
      if(nS)this.batches.push(new SpatialBatch(this.spheres,.5,new THREE.SphereGeometry(.5,8,6)));
      if(nB)this.batches.push(new SpatialBatch(this.boxes,Math.sqrt(3)/2));
    }
    if(this.cameraLab){
      const material=this.boxes.material as THREE.MeshStandardMaterial;
      material.color.set(0xffffff);
      material.map=this.cameraLab.map;
    }
    if (this.markings) (this.boxes.material as THREE.MeshStandardMaterial).map=this.markings.crate;
    if (state.scenario==='wall') (this.boxes.material as THREE.MeshStandardMaterial).color.set(0x5bcabf);
    if (state.scenario==='interaction' || state.scenario==='stacks' || this.avatar) (this.boxes.material as THREE.MeshStandardMaterial).color.set(state.scenario==='navigation'?0x50caff:0xffffff);
    if(this.rig)for(const m of [this.boxes,this.spheres])(m.material as THREE.MeshStandardMaterial).color.set(0xffffff);
    let iS = 0;
    let iB = 0;
    for (const e of this.sandbox.entities) {
      if (this.slots.has(e.id)) continue;
      if (e.shape === 'car') {
        const car = new CarModel();
        this.ctx.viewport.root.add(car.root);
        this.cars.push(car);
        this.slots.set(e.id, { mesh: null, index: 0, car, yaw: e.id === this.sandbox.car ? Number.NaN : (e.yaw ?? 0) });
      } else {
        this.slots.set(e.id, { mesh: null, index: 0, car: null, yaw: 0 });
      }
    }
    for (const e of this.sandbox.entities) {
      const slot = this.slots.get(e.id)!;
      if (e.shape === 'sphere') Object.assign(slot, { mesh: this.spheres, index: iS++ });
      if (e.material && this.debris) continue;
      if (e.shape === 'box') {
        if (e.mass) this.boxes.setColorAt(iB,new THREE.Color(crateColors[this.masses.indexOf(e.mass)]));
        Object.assign(slot, { mesh: this.boxes, index: iB++ });
      }
      if(this.rig && slot.mesh)slot.mesh.setColorAt(slot.index,new THREE.Color(this.rig.color(e.id)));
    }
  }

  private indexDebris():void {
    if (!this.debris) return;
    for(const mesh of this.debris.list) mesh.count=0;
    for(const e of this.sandbox.entities) if(e.material) {
      const mesh=this.debris.meshes[e.material];
      this.slots.set(e.id,{mesh,index:mesh.count++,car:null,yaw:0});
    }
    this.report.textContent=this.broken+' zerstört · '+this.broken*8+' Teile';
  }

  private rain(): void {
    const raw = this.engine.raw;
    const h = this.sandbox.halfExtent - 3;
    let seed = this.sandbox.entities.length * 7919;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    for (let i = 0; i < 50; i++) {
      const id = raw.spawn((rnd() * 2 - 1) * h, 8 + rnd() * 6, (rnd() * 2 - 1) * h, 1);
      raw.set_collider_sphere(id, 0.5, 0, false);
      raw.set_body(id, 0, 1, 0.6, 0.3, 1, 0);
      this.sandbox.entities.push({ id, shape: 'sphere', size: 1 });
    }
    this.rebuildMeshes();
  }

  reset(): void {
    this.profile?.reset();
    this.patrol?.reset();
    this.clearImpulse();
    this.log.replaceChildren();
    this.engine.raw.reset();
    for (const c of this.cars) {
      c.root.removeFromParent();
      disposeObject(c.root);
    }
    this.cars.length = 0;
    this.slots.clear();
    disposeObject(this.ctx.viewport.debug);
    this.ctx.viewport.debug.clear();
    this.eventCount = 0;
    this.lastEventTick=-1;
    this.peakImpulse = 0;
    this.build();
  }

  input(s:InputSample):InputSample {
    if (!this.avatar) return s;
    if (this.driving) return {...s,actions:s.actions|CONTROL_TARGET.car};
    const dir=this.ctx.viewport.camera.getWorldDirection(this.direction);
    const [x,y]=cameraRelativeInput(s.x,s.y,Math.atan2(dir.x,dir.z));
    const actions=CONTROL_TARGET.foot|CHARACTER_ACTION.directional|CHARACTER_ACTION.variableJump|
      (s.keys?.shift ? CHARACTER_ACTION.run : 0)|(s.keys?.space ? CHARACTER_ACTION.jump : 0)|
      (this.patrol && s.keys?.crouch ? CHARACTER_ACTION.crouch : 0);
    return {x,y,actions};
  }

  transfer(): Snapshot {
    if (state.scenario==='load') {
      const raw=this.engine.raw;
      if (raw.sleeping_count()===raw.entity_count) {
        this.restingSince??=raw.tick;
        // Wait for the last interpolated pose. Keep an owned copy across WASM growth.
        if (raw.tick>this.restingSince) {
          if (this.frozen && raw.tick-this.lastEventTick<30) return this.frozen;
          const s=this.engine.syncMatrices();
          this.frozen={...s,ids:s.ids.slice(),data:s.data.slice()};
          return s;
        }
      } else {
        this.restingSince=undefined;
        this.frozen=undefined;
      }
    }
    if (this.debris) {
      const changes=syncFractures(this.engine.raw,this.ctx.runtime.memory,this.sandbox,this.broken);
      if(changes) {
        for(const hit of changes) this.slots.delete(hit.id);
        this.broken+=changes.length;
        this.indexDebris();
        const last=changes.at(-1)!;
        this.report.textContent+=' · '+BREAK_MATERIALS[last.material].label+' bei '+last.impulse.toFixed(1)+' N·s';
      }
    }
    return this.engine.syncMatrices();
  }

  apply(s: Snapshot): void {
    if (s===this.frozen) return;
    const d = s.data;
    let dirty=!this.batches.length;
    for (let i = 0; i < s.count; i++) {
      if (this.avatar && s.ids[i]===this.sandbox.actor) {
        this.tmp.fromArray(d,i*s.stride);
        this.avatar.root.position.setFromMatrixPosition(this.tmp);
        this.avatar.root.quaternion.setFromRotationMatrix(this.tmp);
        continue;
      }
      this.rig?.position(s.ids[i],d,i*s.stride);
      if(this.lab?.apply(s,i))continue;
      const slot = this.slots.get(s.ids[i]);
      if (!slot) continue;
      const o = i * s.stride;
      if (slot.mesh) {
        // Avoid allocating a typed-array view per instance on every frame.
        const dst=slot.mesh.instanceMatrix.array;
        const start=slot.index*16;
        for(let k=0;k<16;k++){
          if(!dirty&&dst[start+k]!==d[o+k])dirty=true;
          dst[start+k]=d[o+k];
        }
      } else if (slot.car) {
        this.tmp.fromArray(d, o);
        const root = slot.car.root;
        root.position.setFromMatrixPosition(this.tmp);
        root.quaternion.setFromRotationMatrix(this.tmp);
        // Unpowered cars have no vehicle heading: use the spawn yaw.
        if (!Number.isNaN(slot.yaw)) root.quaternion.copy(this.yawQ.setFromAxisAngle(this.up, slot.yaw));
      }
    }
    if (this.debris) for(const mesh of this.debris.list) {
      mesh.instanceMatrix.needsUpdate=true;
      mesh.boundingSphere=null;
    }
    if (dirty&&this.spheres) { this.spheres.instanceMatrix.needsUpdate = true; this.spheres.boundingSphere=null; }
    if (dirty&&this.boxes) { this.boxes.instanceMatrix.needsUpdate = true; this.boxes.boundingSphere=null; }
  }

  private clearBatches(){
    for(const batch of this.batches)batch.dispose();
    this.batches.length=0;
  }

  prepareView(){
    if(!this.batches.length)return;
    const {camera,renderer}=this.ctx.viewport;
    camera.updateMatrixWorld();
    let visible=0,far=0,saved=0;
    for(const batch of this.batches){
      batch.update(camera,renderer.domElement.height,this.detail,renderer.shadowMap.enabled);
      visible+=batch.grid.nearCount+batch.grid.farCount;
      far+=batch.grid.farCount;
      saved+=batch.savedTriangles;
    }
    const total=(this.boxes?.count??0)+(this.spheres?.count??0);
    const label=this.detail==='full'?total+' Instanzen · volle Auflösung':
      visible+' / '+total+' gezeichnet · '+far+' vereinfacht · '+saved+' Dreiecke eingespart';
    if(this.visibility.textContent!==label)this.visibility.textContent=label;
  }

  frame(dt:number): void {
    this.cameraLab?.draw(dt,this.cameraTarget());
    const tick=this.engine.raw.tick;
    if(this.patrol && (tick!==this.lastEventTick || this.lastDebug!==this.patrol.debug())) {
      this.lastDebug=this.patrol.debug();
      const team=readPatrol(this.engine.raw,this.ctx.runtime.memory,this.lastDebug && !!this.sandbox.passages);
      if(team) this.patrol.draw(team,readPerception(this.engine.raw,this.ctx.runtime.memory,this.lastDebug));
    }
    if(this.observer && (tick!==this.lastEventTick || this.lastDebug!==this.observer.debug())) {
      this.lastDebug=this.observer.debug();
      const [o]=readPerception(this.engine.raw,this.ctx.runtime.memory,this.lastDebug);
      if(o) this.observer.draw(o,this.sandbox.car);
    }
    this.rig?.draw();
    if (tick===this.lastEventTick) return;
    this.lab?.draw(this.engine.raw.tick_rate);
    if (this.avatar && this.sandbox.actor) {
      const st=readCharacter(this.engine.raw,this.sandbox.actor);
      if (st) this.avatar.update(st,Math.max(0,tick-this.lastEventTick)/this.engine.raw.tick_rate);
    }
    this.lastEventTick=tick;
    if (state.scenario==='stacks') this.rest.textContent=this.engine.raw.sleeping_count()+' / '+this.sandbox.entities.length;
    // Events of the last tick (the app runs 0..n ticks per frame; enough for a log).
    const events = readEvents(this.engine.raw, this.ctx.runtime.memory);
    for (const ev of events) {
      this.eventCount++;
      this.peakImpulse = Math.max(this.peakImpulse, ev.impulse);
      if (ev.kind === 'begin' && ev.impulse > 2000) this.ctx.viewport.rig.shake(Math.min(1, ev.impulse / 8000));
      if (ev.kind === 'begin' && ev.impulse > 50) {
        const line = el('div');
        line.textContent = `Tick ${this.engine.raw.tick}: ${ev.a} ↔ ${ev.b} · ${ev.impulse.toFixed(0)} N·s`;
        this.log.prepend(line);
        while (this.log.childElementCount > 6) this.log.lastElementChild?.remove();
      }
    }
    this.info.textContent = `${this.engine.raw.entity_count} Körper · ${this.engine.raw.contacts} Kontakte · ${this.engine.raw.pair_candidates} Paare · ${this.eventCount} Events`;
  }

  cameraEntity() { return this.avatar && !this.driving ? this.sandbox.actor??0 : this.sandbox.car; }

  cameraTarget() {
    if (this.avatar && !this.driving) return this.avatar.root;
    return this.slots.get(this.sandbox.car)?.car?.root;
  }

  pick(x: number, y: number): number {
    const hit = this.ctx.viewport.pick(x, y, [this.spheres, this.boxes,...(this.debris?.list??[])].filter((m): m is THREE.InstancedMesh => !!m));
    if (hit?.instanceId === undefined) return 0;
    for (const [id, slot] of this.slots) if (slot.mesh === hit.object && slot.index === hit.instanceId) {
      if (!this.observer && (state.scenario==='interaction' || state.scenario==='stacks' || state.scenario==='load' || this.debris) && this.tool!=='inspect') this.push(id,hit.point);
      return id;
    }
    return 0;
  }

  private clearImpulse():void {
    this.feedback.textContent='';
    this.zone.visible=this.arrow.visible=false;
  }

  private push(id:number,point:THREE.Vector3):void {
    this.clearImpulse();
    const raw=this.engine.raw;
    if (this.tool==='radial') {
      const origin=this.zone.position.set(point.x,0,point.z);
      const count=raw.radial_impulse(origin.x,origin.y,origin.z,this.radius,this.strength);
      this.zone.scale.setScalar(this.radius);
      this.zone.visible=true;
      this.feedback.textContent=count+' Körper · Radius '+this.radius+' m · max. '+this.strength+' N·s';
      return;
    }
    const dir=point.clone().sub(this.ctx.viewport.camera.position);
    dir.y=0;
    dir.normalize();
    dir.y=.35;
    dir.normalize();
    const impulse=dir.clone().multiplyScalar(this.strength);
    if (!raw.apply_loads(new Float32Array([id,...impulse.toArray(),...point.toArray()]),false)) return;
    this.arrow.position.copy(point);
    this.arrow.setDirection(dir);
    this.arrow.setLength(1.5+this.strength/20);
    this.arrow.visible=true;
    this.feedback.textContent='Körper '+id+' · '+this.strength+' N·s · Tick '+raw.tick;
  }

  dispose(): void {
    this.clearBatches();
    this.terrainLab?.dispose();
    this.cameraLab?.dispose();
    this.queries?.dispose();
    this.rig?.dispose();
    this.lab?.dispose();
    this.patrol?.dispose();
    this.observer?.dispose();
    this.debris?.dispose();
    this.markings?.dispose();
    this.avatar?.dispose?.();
    this.engine.dispose();
  }
}
