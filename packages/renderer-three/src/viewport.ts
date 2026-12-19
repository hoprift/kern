import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CameraRig } from '../../engine-runtime/src/camera/rig.ts';
import { applyPreset, findPreset } from '../../engine-runtime/src/camera/presets.ts';
import { orbit } from '../../engine-runtime/src/camera/modes.ts';
import type { CameraInput, CameraSubject } from '../../engine-runtime/src/camera/types.ts';
import type { VehicleMotion } from '../../engine-runtime/src/camera/vehicle.ts';
import { directorPose, type Shot } from '../../engine-runtime/src/replay-director.ts';
import { graphicsProfile, type GraphicsLevel } from '../../engine-runtime/src/graphics.ts';
import { createRenderer, resizeRenderer, disposeObject } from './resources.ts';
import { Bloom } from './bloom.ts';
import { Daylight } from './daylight.ts';
import { Surfaces } from './surfaces.ts';
import type { Finish } from '../../engine-runtime/src/finishes.ts';

/** `orbit` (OrbitControls over the scene) or a camera preset id. */
import {frameBudget} from '../../engine-runtime/src/graphics.ts'
import {fixedView} from '../../engine-runtime/src/experience.ts'
export type CameraMode = string;

export interface CameraTarget {
  vehicle?: VehicleMotion;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Look height above `position` (default per mode). */
  height?: number;
}

/**
 * Renderer, camera, lights and ground shared by all scenes. Scenes put
 * their objects into `root` (cleared on scene switch) and debug geometry
 * into `debug` (toggled by the collider view).
 */
export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
  readonly controls: OrbitControls;
  readonly root = new THREE.Group();
  readonly debug = new THREE.Group();
  cameraMode: CameraMode = 'orbit';

  readonly fill = new THREE.HemisphereLight(0xbfd4ff, 0x2a2420, 0.9);
  readonly sun = new THREE.DirectionalLight(0xffffff, 2.2);
  readonly daylight = new Daylight();
  readonly surfaces = new Surfaces();
  private bloom?: Bloom;
  private wantBloom = false;
  private wantShadows = true;
  get supportsBloom() { return this.renderer.extensions.has('EXT_color_buffer_float'); }
  private ground: THREE.Object3D | null = null;
  /** Camera rig for all non-orbit modes; scenes may call `rig.shake()`. */
  readonly rig = new CameraRig(orbit());
  private readonly cameraInput: CameraInput = { lookX: 0, lookY: 0, zoom: 0 };
  private readonly tmp = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();

  private readonly events = new AbortController();
  private readonly observer: ResizeObserver;
  private quality?: GraphicsLevel;
  get profile() { return graphicsProfile(this.quality ?? 'high'); }

  constructor(container: HTMLElement, quality: GraphicsLevel = 'high') {
    this.renderer = createRenderer();
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x111318);
    this.scene.add(this.fill, this.daylight.dome);
    this.scene.add(this.sun, this.sun.target, this.root, this.debug);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.bindCameraInput(this.renderer.domElement);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.setQuality(quality);
  }

  setQuality(level: GraphicsLevel, shadows = this.wantShadows, bloom = this.wantBloom) {
    if (level === this.quality && shadows === this.wantShadows && bloom === this.wantBloom) return;
    this.wantBloom = bloom;
    this.wantShadows = shadows;
    this.quality = level;
    if (bloom && this.profile.bloom && this.supportsBloom) this.bloom ??= new Bloom();
    else {
      this.bloom?.dispose();
      this.bloom = undefined;
    }
    const shadow = shadows ? this.profile.shadow : 0;
    const light = this.sun.shadow;
    const size = Math.min(shadow || 1, this.renderer.capabilities.maxTextureSize);
    if (light.map && light.mapSize.x !== size) {
      light.map.dispose();
      light.map = null;
    }
    this.renderer.shadowMap.enabled = this.sun.castShadow = shadow > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    light.mapSize.setScalar(size);
    light.needsUpdate = true;
    this.resize();
  }

  dispose() {
    if (this.events.signal.aborted) return;
    this.events.abort();
    this.observer.disconnect();
    this.controls.dispose();
    this.clearScene();
    this.sun.dispose();
    this.bloom?.dispose();
    disposeObject(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Ground plane with grid; also frames camera, fog and shadows. */
  setGround(halfExtent: number, opts: { grid?: boolean; color?: number; finish?: Finish } = {}): void {
    this.removeGround();
    const size = halfExtent * 2;
    const group = new THREE.Group();
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ color: opts.color ?? 0x1f2229, roughness: 0.95 }),
    );
    if (opts.finish) this.surfaces.apply(plane.material, opts.finish);
    plane.rotation.x = -Math.PI / 2;
    plane.receiveShadow = true;
    group.add(plane);
    if (opts.grid !== false) {
      const divisions = Math.min(200, Math.round(size));
      const grid = new THREE.GridHelper(size, divisions, 0x434a5a, 0x2c313c);
      grid.position.y = 0.002;
      group.add(grid);
    }
    this.ground = group;
    this.scene.add(group);

    const s = Math.min(halfExtent + 4, 120);
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: s * 4 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.position.set(s * 0.5, s * 1.4, s * 0.35);
    this.scene.fog = new THREE.Fog(0x111318, halfExtent * 2.5, halfExtent * 6);
    this.camera.far = Math.max(500, halfExtent * 8);
    this.camera.updateProjectionMatrix();
  }

  /** Puts the orbit camera at a default overview position. */
  frame(halfExtent: number): void {
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, halfExtent * 1.5, halfExtent * 1.8);
    this.controls.update();
  }

  /** Clears everything scenes added. */
  private removeGround(): void {
    if (!this.ground) return;
    this.scene.remove(this.ground);
    disposeObject(this.ground);
    this.ground = null;
  }

  /** Removes everything scene-specific (objects, debug geometry, ground). */
  clearScene(): void {
    this.rig.resetChase();
    this.removeGround();
    for (const group of [this.root, this.debug]) {
      disposeObject(group);
      group.clear();
    }
    this.renderer.renderLists.dispose();
  }

  /**
   * Switches the camera: `orbit` = free OrbitControls over the scene,
   * anything else = a camera preset id (`CAMERA_PRESETS`) run by the rig.
   * The rig blends from the current view, so switches never jump.
   */
  setCameraMode(mode: CameraMode, subject?: CameraTarget): void {
    if (mode === this.cameraMode) return;
    const dir = this.camera.getWorldDirection(this.tmp);
    const pose = this.rig.pose;
    pose.position = this.camera.position.toArray();
    pose.look = this.camera.position.clone().addScaledVector(dir, 10).toArray();
    pose.fov = this.camera.fov;
    this.cameraMode = mode;
    if (mode === 'orbit') {
      this.controls.target.fromArray(this.rig.pose.look);
      this.camera.up.set(0, 1, 0);
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
      return;
    }
    if(mode==='isometric'||mode==='side'){
      this.rig.setMode(fixedView(mode),.45,subject?this.subjectOf(subject):null)
      return
    }
    const preset = findPreset(mode) ?? findPreset('third-person')!;
    applyPreset(this.rig, preset, subject ? this.subjectOf(subject) : null);
  }

  sensitivity=1;
  invertY=false;
  look(x:number,y:number) {
    this.cameraInput.lookX+=x*this.sensitivity;
    this.cameraInput.lookY+=y*this.sensitivity*(this.invertY?-1:1);
  }

  /** Per-frame camera update; consumes the accumulated mouse input. */
  updateCamera(dt: number, target?: CameraTarget, move?: [number, number, number], fast = false, shot?: Shot): void {
    const input = this.cameraInput;
    if (shot && target) this.cameraMode = 'replay.director';
    if (this.cameraMode === 'orbit') {
      this.controls.enabled = true;
      this.controls.update();
    } else {
      this.controls.enabled = false;
      const subject = target ? this.subjectOf(target) : null;
      const pose = shot && subject ? directorPose(shot,subject,this.rig.collide)
        : this.rig.update(dt, subject, { ...input, move, fast });
      this.camera.position.fromArray(pose.position);
      this.camera.up.set(Math.sin(pose.roll), Math.cos(pose.roll), 0);
      this.camera.lookAt(this.tmp.fromArray(pose.look));
      if (Math.abs(this.camera.fov - pose.fov) > 1e-3) {
        this.camera.fov = pose.fov;
        this.camera.updateProjectionMatrix();
      }
      this.controls.target.fromArray(pose.look);
    }
    input.lookX = 0;
    input.lookY = 0;
    input.zoom = 0;
  }

  private subjectOf(t: CameraTarget): CameraSubject {
    const f = this.tmp.set(0, 0, 1).applyQuaternion(t.quaternion);
    return { position: t.position.toArray(), yaw: Math.atan2(f.x, f.z), height: t.height, vehicle: t.vehicle };
  }

  /** Mouse drag = look, wheel = zoom while a rig camera is active. */
  private bindCameraInput(el: HTMLElement): void {
    let drag: { x: number; y: number } | null = null;
    const { signal } = this.events;
    el.addEventListener('pointerdown', (e) => {if(e.button===0) drag = { x: e.clientX, y: e.clientY };}, { signal });
    window.addEventListener('pointerup', () => (drag = null), { signal });
    window.addEventListener('pointercancel', () => (drag = null), { signal });
    el.addEventListener('pointermove', (e) => {
      if (!drag || this.cameraMode === 'orbit') return;
      this.look((e.clientX-drag.x)*.005,(drag.y-e.clientY)*.005);
      drag = { x: e.clientX, y: e.clientY };
    }, { signal });
    el.addEventListener('wheel', (e) => {
      if (this.cameraMode === 'orbit') return;
      this.cameraInput.zoom += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false, signal });
  }

  /** Raycast from a canvas pixel. */
  pick(clientX: number, clientY: number, objects: THREE.Object3D[]): THREE.Intersection | undefined {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObjects(objects, true)[0];
  }

  render(): void {
    if (this.bloom) this.bloom.render(this.renderer, this.scene, this.camera, this.profile.bloom);
    else this.renderer.render(this.scene, this.camera);
  }

  private readonly budget=frameBudget()
  private renderScale=1
  adapt(now:number,active:boolean){
    if(!active){this.budget.reset();return}
    const next=this.budget.sample(now,this.quality==='low'?30:60)
    if(Math.abs(this.renderScale-next)>.05){
      this.renderScale=next
      this.resize()
    }
  }
  private resize(): void {
    const parent = this.renderer.domElement.parentElement;
    if (parent) resizeRenderer(this.renderer, this.camera, parent.clientWidth, parent.clientHeight,
      Math.min(window.devicePixelRatio, 2) * this.profile.scale * this.renderScale);
  }
}
