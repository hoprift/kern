import * as THREE from 'three';
import { batchStatics, TyreEffects } from '@kern/renderer-three';
import type { VehicleMotion } from '../../../../packages/engine-runtime/src/camera/vehicle.ts';
import { locateTyres, tyreContact, tyreResponse } from '../../../../packages/engine-runtime/src/tyres.ts';
import { MATERIALS, type MaterialId } from '../../../../packages/engine-runtime/src/materials.ts';
import { GroundQueries } from '../../../../packages/engine-runtime/src/forma/ground.ts';
import { MATERIAL_SETUP, WHEEL_SETUP, type WheelCourse } from '../../../../packages/engine-runtime/src/track.ts';
import { showCourse, wheelPanel } from '../wheel-debug.ts';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import type { ReplayMeta } from '../../../../packages/engine-runtime/src/replay.ts';
import { RACING_SETUP, setupRacing, testTrack, type Obstacle, type Pose, type TrackLayout } from '../../../../packages/engine-runtime/src/track.ts';
import { touringParams, VEHICLE_PARAMS, checkParamLayout } from '../../../../packages/engine-runtime/src/vehicle-params.ts';
import { CAR_SIZE, VEHICLE_COLLIDER } from '../../../../packages/engine-runtime/src/collision.ts';
import { colliderRing, staticCollidersDebug } from '../debug-draw.ts';
import type { InputSample } from '../input.ts';
import { checkbox, byId, button, row, section, slider, selectInput } from '../ui.ts';
import type { DemoScene, SceneContext, SceneDefinition } from './types.ts';

/** Racing prototype: one Rust-simulated car on a simple test track. */
export const racingScene: SceneDefinition = {
  id: 'racing',
  label: 'Racing',
  preferredCamera: 'vehicle.chase',
  async create(ctx) {
    if (ctx.playback) course = ctx.playback.wheelCourse;
    return new RacingScene(ctx, testTrack(course));
  },
};

/** Live-tuned parameters survive scene reloads within the session. */
let tunedParams: Float32Array | null = null;
let testMaterial: MaterialId | undefined;
let course: WheelCourse | undefined;
let formaWheels = false;

/** Used by replay playback to restore the recorded parameters. */
export function setTunedParams(params: ArrayLike<number> | undefined): void {
  tunedParams = params ? Float32Array.from(params) : null;
}

export class RacingScene implements DemoScene {
  readonly engine: EngineBridge;
  readonly vehicleId: number;
  protected readonly ctx: SceneContext;
  protected readonly spawn: Pose;
  private readonly car: CarModel;
  private telemetry: Float32Array;
  private readonly hud = byId('hud');
  private paramsUi: HTMLElement | null = null;
  private hudText = '';
  private hudAge = 0;
  hudMode(){ return this.autopilot?'Autopilot':'Manuell'; }
  private autopilot=false;
  input(sample: InputSample): InputSample {
    return this.autopilot ? {x:0,y:0,actions:32} : sample;
  }
  private readonly outline:THREE.Line;
  protected readonly carBox?:true;
  private readonly sceneKind: 'racing' | 'forma';
  private readonly ground?: GroundQueries;
  private readonly material?: MaterialId;
  protected readonly setup: number;
  private readonly showWheels?: ReturnType<typeof wheelPanel>;
  private wheelData?: Float32Array;
  private readonly trails?: TyreEffects;
  private readonly contacts = Array.from({length:4}, tyreContact);
  private readonly probes = new Float32Array(15);
  private halfBase = 1.3;
  /** Extra replay meta (e.g. the Forma world id). */
  protected replayExtra: Partial<ReplayMeta> = {};

  constructor(
    ctx: SceneContext,
    track: TrackLayout,
    opts: { settings?: boolean; scene?: 'racing' | 'forma'; obstacleMeshes?: boolean; ground?: boolean } = {},
  ) {
    this.ctx = ctx;
    this.spawn = track.spawn;
    this.sceneKind = opts.scene ?? 'racing';
    this.engine = new EngineBridge(ctx.runtime, track.halfExtent, ctx.tickRate);
    const raw = this.engine.raw;
    checkParamLayout(ctx.runtime.wasm.vehicle_param_names(), ctx.runtime.wasm.WasmEngine.default_vehicle_params());

    if (this.sceneKind === 'racing' && ctx.playback) testMaterial = ctx.playback.material;
    if (opts.ground !== false) ctx.viewport.setGround(track.halfExtent, { grid: false, finish: testMaterial ?? 'asphalt' });
    ctx.viewport.frame(40);
    if (track.centerLine.length) ctx.viewport.root.add(trackLine(track.centerLine));
    if (opts.obstacleMeshes !== false) ctx.viewport.root.add(trackObstacles(track));

    this.setup = ctx.playback ? ctx.playback.setup ?? 1 :
      this.sceneKind === 'racing' || (track.profile && formaWheels) ? WHEEL_SETUP : track.profile ? MATERIAL_SETUP : RACING_SETUP;
    if (this.sceneKind === 'racing') {
      this.material = testMaterial;
      const options: [string, string][] = Object.entries(MATERIALS).map(([id, m]) => [id, m.label]);
      const choice = selectInput([['', 'Standard'], ...options], testMaterial ?? '', value => {
        testMaterial = value ? value as MaterialId : undefined;
        ctx.rebuild();
      });
      choice.id = 'track-material';
      const test = selectInput([['', 'Ebene'], ['split', 'Asphalt / Gras'], ['ramp', 'Sprungrampe']], course ?? '', value => {
        course = value ? value as WheelCourse : undefined;
        testMaterial = undefined;
        ctx.rebuild();
      });
      test.id = 'wheel-course';
      choice.disabled = !!course;
      this.replayExtra = { wheelCourse: track.wheelCourse };
      ctx.settings.append(section('Teststrecke', row('Radtest', test), row('Belag', choice)));
      showCourse(track, ctx.viewport.root);
      if (track.wheelCourse) ctx.viewport.surfaces.bind(ctx.viewport.root);
    } else if (track.profile) {
      formaWheels = this.setup === WHEEL_SETUP;
      const enabled = checkbox(formaWheels, on => { formaWheels = on; ctx.rebuild(); });
      enabled.id = 'forma-wheels';
      ctx.settings.append(section('Fahrwerk', row('Vier Radkontakte', enabled)));
    }
    this.carBox=ctx.playback ? ctx.playback.carBox : true;
    try {this.vehicleId = setupRacing(this.engine, track, tunedParams ?? undefined, this.setup, this.material,this.carBox);}catch(e){this.engine.dispose();throw e}
    if (track.profile && this.setup >= MATERIAL_SETUP) this.ground = new GroundQueries(track.profile, () => raw);
    if (this.setup === WHEEL_SETUP) {
      this.showWheels = wheelPanel(ctx.settings);
      this.trails = new TyreEffects(ctx.viewport.root);
      this.halfBase = raw.vehicle_params(this.vehicleId)[8] / 2;
    }
    this.car = new CarModel();
    ctx.viewport.root.add(this.car.root);
    this.outline=this.carBox ? new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(CAR_SIZE.width,.98,CAR_SIZE.length)),
      new THREE.LineBasicMaterial({color:0x5aa9ff,depthTest:false})) : colliderRing(VEHICLE_COLLIDER.radius);
    ctx.viewport.debug.add(staticCollidersDebug(this.engine, ctx.runtime.memory), this.outline);
    this.telemetry = new Float32Array(ctx.runtime.memory.buffer, raw.telemetry_ptr(), 9);
    this.hud.hidden = false;

    if(track.centerLine.length) ctx.settings.append(section('Strecken-Bot',row('Autopilot',checkbox(false,on=>{this.autopilot=on;if(document.activeElement instanceof HTMLElement) document.activeElement.blur();}))));
    if (opts.settings !== false) this.buildSettings();
  }

  clearTrails() {
    this.ctx.viewport.rig.resetChase();
    this.trails?.clear();
    this.ctx.atmosphere.sound?.resetVehicle();
  }

  reset(): void {
    this.clearTrails();
    const { x, y, z, yaw } = this.spawn;
    this.engine.raw.reset_vehicle(this.vehicleId, x, y, z, yaw);
  }

  transfer(): Snapshot {
    return this.engine.syncTransforms();
  }

  apply(s: Snapshot): void {
    const d = s.data;
    for (let i = 0; i < s.count; i++) {
      if (s.ids[i] !== this.vehicleId) continue;
      const o = i * s.stride;
      this.car.root.position.set(d[o], d[o + 1], d[o + 2]);
      this.car.root.quaternion.set(d[o + 3], d[o + 4], d[o + 5], d[o + 6]);
      this.outline.position.copy(this.car.root.position);
      this.outline.quaternion.copy(this.car.root.quaternion);
    }
  }

  frame(dt: number): void {
    if (!this.engine.raw.vehicle_telemetry(this.vehicleId)) return;
    const t = this.readTelemetry();
    this.car.update(t.forwardSpeed, t.steer, dt);
    if (this.showWheels) {
      const raw = this.engine.raw;
      if (!this.wheelData?.byteLength) this.wheelData = new Float32Array(this.ctx.runtime.memory.buffer, raw.wheels_ptr(), 18);
      this.car.suspend(this.wheelData, this.halfBase);
      locateTyres(this.contacts,t,this.car.root.position.y,this.halfBase,this.wheelData);
      if (this.hudAge + dt >= 0.05) this.showWheels(this.wheelData, raw.tick);
    }
    const kmh = Math.abs(t.forwardSpeed) * 3.6;
    this.car.follow(t.forwardSpeed,t.lateralSpeed,t.yawRate,this.engine.raw.sim_time,this.wheelData);
    const gear = t.forwardSpeed < -0.3 ? 'R' : t.speed < 0.3 ? 'N' : 'D';
    const hit = this.engine.raw.contacts > 0;
    const p = this.car.root.position;
    const split = this.replayExtra.wheelCourse === 'split';
    const hits = this.ground && this.trails ? this.probeWheels(p) : undefined;
    const surface = split ? (p.x >= this.spawn.x ? MATERIALS.asphalt : MATERIALS.grass)
      : this.material ? MATERIALS[this.material] : hits ? this.ground?.feedbackAt(p.x,p.y-.5,p.z,hits,0)
      : this.ground?.feedback(p.x, p.y - 0.5, p.z);
    if (this.trails) {
      const { cfg } = this.ctx.atmosphere;
      const wet = cfg.weather === 'rain' ? 1 : this.ctx.viewport.surfaces.wetness.value;
      for (let i=0;i<4;i++) {
        const c = this.contacts[i], k = 5*(i+1);
        const road = split ? (c.x >= this.spawn.x ? MATERIALS.asphalt : MATERIALS.grass)
          : hits ? this.ground?.feedbackAt(c.x,c.y,c.z,hits,k) : surface;
        if (hits && Math.abs(hits[k]-c.y)<.31) c.y = hits[k];
        tyreResponse(c, road ?? MATERIALS.asphalt, t.speed, wet);
      }
      this.trails.update(this.engine.raw.sim_time,p,this.contacts,cfg.tracks,cfg.particles);
    }
    this.ctx.atmosphere.surface = surface;
    this.ctx.atmosphere.vehicle(this.car.root,t.speed,t.forwardSpeed,t.drifting,hit,this.trails ? this.contacts : undefined);
    (this.outline.material as THREE.LineBasicMaterial).color.setHex(hit ? 0xff5a5a : 0x5aa9ff);
    // DOM updates at most 20×/s and only when the text changed.
    this.hudAge += dt;
    if (this.hudAge < 0.05) return;
    this.hudAge = 0;
    const text = `<div class="speed">${kmh.toFixed(0)} <small>km/h</small></div>
      ${surface ? '<div>' + surface.label + '</div>' : ''}
      <div>${gear} · Quer ${t.lateralSpeed.toFixed(1)} m/s${t.drifting ? ' · <b style="color:var(--warn)">DRIFT</b>' : ''}${hit ? ' · <b style="color:var(--bad, #ff5a5a)">KONTAKT</b>' : ''}</div>`;
    if (text !== this.hudText) {
      this.hudText = text;
      this.hud.innerHTML = text;
    }
  }

  private probeWheels(p: THREE.Vector3) {
    const xyz = this.probes;
    xyz[0] = p.x; xyz[1] = p.y-.5; xyz[2] = p.z;
    for (let i=0;i<4;i++) {
      const c = this.contacts[i], k = 3*(i+1);
      xyz[k] = c.x; xyz[k+1] = c.y; xyz[k+2] = c.z;
    }
    return this.engine.raw.probe_ground(xyz,0,0);
  }

  readTelemetry() {
    let t = this.telemetry;
    if (t.byteLength === 0) {
      // wasm memory grew → rebuild the view
      t = new Float32Array(this.ctx.runtime.memory.buffer, this.engine.raw.telemetry_ptr(), 9);
      this.telemetry = t;
    }
    return {
      speed: t[0], forwardSpeed: t[1], lateralSpeed: t[2], steer: t[3], yaw: t[4],
      yawRate: t[5], drifting: t[6] > 0.5, x: t[7], z: t[8],
    };
  }

  cameraEntity() { return this.vehicleId; }

  cameraTarget() {
    return this.car.target;
  }

  replayMeta(): ReplayMeta {
    return {
      format: 'engine-replay',
      version: 1,
      scene: this.sceneKind,
      setup: this.setup,
      carBox:this.carBox,
      material: this.material,
      ...this.replayExtra,
      tickRate: this.engine.raw.tick_rate,
      vehicleParams: Array.from(this.engine.raw.vehicle_params(this.vehicleId)),
    };
  }

  pick(x: number, y: number): number {
    return this.ctx.viewport.pick(x, y, [this.car.root]) ? this.vehicleId : 0;
  }

  dispose(): void {
    this.hud.hidden = true;
    this.engine.dispose();
  }

  protected buildSettings(): void {
    const raw = this.engine.raw;
    const values = raw.vehicle_params(this.vehicleId);
    const rows = VEHICLE_PARAMS.map((p, i) =>
      row(
        p.label,
        slider(values[i], p.min, p.max, p.step, (v) => {
          const current = raw.vehicle_params(this.vehicleId);
          current[i] = v;
          if (raw.set_vehicle_params(this.vehicleId, current)) {
            tunedParams = current;
            this.halfBase = current[8] / 2;
          }
        }),
        `${p.name} (${p.unit})`,
      ),
    );
    const box = section(
      'Fahrzeug',
      ...rows,
      el('div', 'buttons', button('Fahrzeug zurücksetzen', () => this.reset()), button('Touring', () => {
        tunedParams = touringParams();
        raw.set_vehicle_params(this.vehicleId, tunedParams);
        this.halfBase = tunedParams[8] / 2;
        this.paramsUi?.remove();
        this.buildSettings();
      }), button('Standardwerte', () => {
        tunedParams = null;
        raw.set_vehicle_params(this.vehicleId, this.ctx.runtime.wasm.WasmEngine.default_vehicle_params());
        this.halfBase = raw.vehicle_params(this.vehicleId)[8] / 2;
        this.paramsUi?.remove();
        this.buildSettings();
      })),
    );
    this.paramsUi = box;
    this.ctx.settings.append(box);
  }
}

function el(tag: string, className: string, ...children: HTMLElement[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  e.append(...children);
  return e;
}

/** Simple box car; front wheels steer, all wheels spin with the speed. */
export class CarModel {
  readonly root = new THREE.Group();
  private readonly motion: VehicleMotion = {forward:0,lateral:0,yawRate:0,time:0};
  readonly target = { position:this.root.position, quaternion:this.root.quaternion, vehicle:this.motion };

  follow(forward:number,lateral:number,yawRate:number,time:number,wheels?:Float32Array) {
    this.motion.forward = forward;
    this.motion.lateral = lateral;
    this.motion.yawRate = yawRate;
    this.motion.time = time;
    this.motion.load = wheels ? wheels[7]+wheels[10]+wheels[13]+wheels[16] : undefined;
  }
  private readonly wheels: THREE.Mesh[] = [];
  private readonly frontPivots: THREE.Group[] = [];
  private spin = 0;

  constructor() {
    const paint = new THREE.MeshStandardMaterial({ color: 0xe0483e, roughness: 0.35, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.8 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4ff, roughness: 0.1, metalness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(CAR_SIZE.width, 0.5, CAR_SIZE.length), paint);
    body.position.y = 0.35;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 2), glass);
    cabin.position.set(0, 0.8, -0.3);
    body.castShadow = cabin.castShadow = true;
    this.root.add(body, cabin);
    const wheelGeo = new THREE.CylinderGeometry(CAR_SIZE.axleHeight, CAR_SIZE.axleHeight, 0.3, 24).rotateZ(Math.PI / 2);
    for (const [x, z, front] of [[0.95, 1.35, true], [-0.95, 1.35, true], [0.95, -1.35, false], [-0.95, -1.35, false]] as const) {
      const wheel = new THREE.Mesh(wheelGeo, dark);
      wheel.castShadow = true;
      const pivot = new THREE.Group();
      pivot.position.set(x, CAR_SIZE.axleHeight-CAR_SIZE.rideHeight, z);
      pivot.add(wheel);
      this.root.add(pivot);
      this.wheels.push(wheel);
      if (front) this.frontPivots.push(pivot);
    }
  }

  suspend(data: Float32Array, halfBase: number) {
    for (let i=0; i<4; i++) {
      const pivot = this.wheels[i].parent!;
      pivot.position.y = CAR_SIZE.axleHeight-CAR_SIZE.rideHeight + data[6 + 3*i];
      pivot.position.z = i < 2 ? halfBase : -halfBase;
    }
  }

  update(forwardSpeed: number, steer: number, dt: number): void {
    this.spin += (forwardSpeed / CAR_SIZE.axleHeight) * dt;
    for (const w of this.wheels) w.rotation.x = this.spin;
    // Steering right (+) turns the wheels towards −X.
    for (const p of this.frontPivots) p.rotation.y = -steer;
  }
}

function trackLine(points: [number, number][]): THREE.Object3D {
  const geo = new THREE.BufferGeometry().setFromPoints(points.map(([x, z]) => new THREE.Vector3(x, 0.02, z)));
  return new THREE.Line(geo, new THREE.LineDashedMaterial({ color: 0x8a93a6, dashSize: 2, gapSize: 2 })).computeLineDistances();
}

export function trackObstacles(track: TrackLayout) {
  const group = new THREE.Group();
  const palette = new Map<number, THREE.Material>();
  for (const obstacle of track.obstacles) group.add(obstacleMesh(obstacle, palette));
  return batchStatics(group);
}

export function obstacleMesh(o: Obstacle, palette = new Map<number, THREE.Material>()): THREE.Mesh {
  const color = o.kind === 'sphere' ? 0xd9a441 : 0x8a6d4b;
  const material = palette.get(color) ?? new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  palette.set(color, material);
  let geometry: THREE.BufferGeometry;
  switch (o.kind) {
    case 'box':
    case 'obb':
      geometry = new THREE.BoxGeometry(o.half[0] * 2, o.half[1] * 2, o.half[2] * 2);
      break;
    case 'sphere':
      geometry = new THREE.SphereGeometry(o.radius, 20, 12);
      break;
    case 'capsule':
      geometry = new THREE.CapsuleGeometry(o.radius,2*o.segment);
      break;
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(o.radius, o.radius, o.halfHeight * 2, 24);
      break;
    case 'convex':
      geometry = new ConvexGeometry(o.points.map((p) => new THREE.Vector3(...p)));
      break;
  }
  const mesh = new THREE.Mesh(geometry, material);
  if (o.kind !== 'convex') mesh.position.set(...o.center);
  if (o.kind === 'box') mesh.rotation.y = o.yaw ?? 0;
  if (o.kind === 'obb' || o.kind === 'capsule' || o.kind === 'cylinder') mesh.quaternion.set(...o.rotation);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
