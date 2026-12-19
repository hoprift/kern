import {palettes,type Presentation} from '../../../packages/engine-runtime/src/presentation.ts'
import * as T from 'three';
import type { materialFor } from '../../../packages/engine-runtime/src/materials.ts';

import { EFFECTS, lighting } from '../../../packages/engine-runtime/src/environment.ts';
import type { Settings } from '../../../packages/engine-runtime/src/controls.ts';
import type { Viewport } from '@kern/renderer-three';

import { SpatialAudio } from '../../../packages/engine-runtime/src/spatial-audio.ts';
import type { TyreContact } from '../../../packages/engine-runtime/src/tyres.ts';

/** Bounded point pool. Only the live prefix is drawn. */
export class Spray {
  readonly points: T.Points;
  private xyz = new Float32Array(512 * 3);
  private life = new Float32Array(512);
  private count = 0;
  private carry = 0;
  private config: (typeof EFFECTS)[keyof typeof EFFECTS];

  constructor(kind: keyof typeof EFFECTS) {
    const c = (this.config = EFFECTS[kind]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.xyz, 3).setUsage(T.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const material = new T.PointsMaterial({
      color: c.color,
      size: c.size,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    // Smooth particle edges without per-particle textures or extra draw calls.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec2 uv=gl_PointCoord-vec2(0.5);
        diffuseColor.a*=1.0-smoothstep(0.04,0.25,dot(uv,uv));
      `,
      );
    };
    this.points = new T.Points(g, material);
    this.points.frustumCulled = false;
  }

  clear() {
    this.count = this.carry = 0;
    this.points.geometry.setDrawRange(0, 0);
  }

  update(dt: number, source: T.Vector3, rate: number) {
    if (dt <= 0 || (!this.count && !rate)) return;
    const { rise, life } = this.config;
    const span = rise < 0 ? 17 : rise > 2 ? 2 : 1;
    this.carry += dt * rate;
    const add = Math.floor(this.carry);
    this.carry -= add;
    for (let j = 0; j < add && this.count < this.life.length; j++) {
      const i = this.count++;
      this.life[i] = life * (0.7 + Math.random() * 0.3);
      this.xyz[i * 3] = source.x + (Math.random() - 0.5) * span;
      this.xyz[i * 3 + 1] = source.y + (rise < 0 ? 10 : Math.random() * 0.4);
      this.xyz[i * 3 + 2] = source.z + (Math.random() - 0.5) * span;
    }
    for (let i = this.count - 1; i >= 0; i--) {
      this.xyz[i * 3 + 1] += rise * dt;
      this.xyz[i * 3] += Math.sin(i * 42) * dt;
      if ((this.life[i] -= dt) <= 0) {
        this.life[i] = this.life[--this.count];
        this.xyz.copyWithin(i * 3, this.count * 3, this.count * 3 + 3);
      }
    }
    this.points.geometry.setDrawRange(0, this.count);
    const positions = this.points.geometry.attributes.position as T.BufferAttribute;
    positions.clearUpdateRanges();
    if (this.count) {
      positions.addUpdateRange(0, this.count * 3);
      positions.needsUpdate = true;
    }
  }
}

/** One shared set of emitters per viewport. Scenes supply just the source events. */
export class Atmosphere {
  surface: ReturnType<typeof materialFor>;
  readonly cfg: Settings;
  private v: Viewport;
  private effects = {
    rain: new Spray('rain'),
    dust: new Spray('dust'),
    smoke: new Spray('smoke'),
    sparks: new Spray('sparks'),
    splash: new Spray('splash'),
  };
  private sky = new T.Color();
  private fog = new T.Fog(0x111318, 40, 200);
  private scratch = new T.Color();
  private direction = new T.Vector3();
  private source = new T.Vector3();
  private origin = new T.Vector3();
  private exhaust = new T.Vector3();
  private stepDistance = 0;
  private speed = 0;
  private forward = 0;
  private driving = false;
  private wheels?: readonly TyreContact[];
  private hit = false;
  private drift = false;
  private grounded = true;
  private lastTick = 0;
  private scene = '';
  presentation?:Presentation
  private hour = 14;
  private firstFrame = true;
  private flash = 0;
  sound?: SpatialAudio;

  constructor(view: Viewport, cfg: Settings) {
    this.cfg = cfg;
    this.v = view;
    for (const spray of Object.values(this.effects)) view.scene.add(spray.points);
  }

  reset(scene: string) {
    this.scene = scene;
    this.presentation=undefined
    this.sound?.ambience(0,false)
    this.lastTick = this.speed = this.stepDistance = this.flash = 0;
    this.hour = this.cfg.daylight;
    this.firstFrame = true;
    this.sky.setHex(0x111318);
    this.driving = this.hit = this.drift = false;
    this.wheels = undefined;
    this.grounded = true;
    this.surface = undefined;
    for (const spray of Object.values(this.effects)) spray.clear();
    this.sound?.update(this.v.camera.position, this.v.camera.getWorldDirection(this.direction), this.source, 0, false);
  }

  vehicle(car: T.Object3D, speed: number, forward: number, drift: boolean, hit: boolean, wheels?: readonly TyreContact[]) {
    this.forward = forward;
    this.wheels = wheels;
    this.source.copy(car.position);
    car.localToWorld(this.exhaust.set(0.65, -0.26, -2.16));
    this.speed = speed;
    this.driving = true;
    if (hit && !this.hit) {
      this.sound?.play('impact', this.source, this.surface?.pitch);
      this.flash = 0.13;
    }
    if (!wheels && drift && !this.drift) this.sound?.play('skid', this.source, this.surface?.pitch);
    this.hit = hit;
    this.drift = drift;
  }

  walker(p: T.Vector3, speed: number, grounded: boolean) {
    this.source.copy(p);
    if (grounded && !this.grounded) this.sound?.play('land', p, this.surface?.pitch);
    this.grounded = grounded;
    this.speed = speed;
    this.driving = false;
    this.hit = this.drift = false;
  }

  frame(time: number, dt: number, running: boolean, target?: T.Vector3) {
    const { v, cfg, effects } = this;
    const elapsed = Math.max(0, Math.min(0.2, time - this.lastTick));
    this.lastTick = time;
    const alpha = this.firstFrame ? 1 : 1 - Math.exp(-4 * dt);
    const profile=this.presentation
    const weather=profile?.weather??cfg.weather
    this.hour += ((profile?.hour??cfg.daylight) - this.hour) * alpha;
    const sky = lighting(this.hour, weather);
    if(profile){
      const colors=palettes[profile.look]
      if(weather==='clear')sky.sky=colors.sky
      if(profile.look==='sunset')sky.sunColor=0xffc48a
      if(profile.look==='night'||profile.look==='dusk'){
        sky.fill+=.42
        sky.ambient=0xb6cfff
        sky.distance=Math.min(105,sky.distance)
        sky.fogStart=.1
      }
      this.sound?.ambience(running?colors.wind:0,weather==='rain')
    }
    const outdoors = !!profile|| ['explore', 'forma', 'character', 'racing'].includes(this.scene);
    this.scratch.setHex(outdoors ? sky.sky : 0x15181e).multiplyScalar(0.09 + 0.91 * sky.day);
    this.sky.lerp(this.scratch, alpha);
    v.scene.background = this.sky;
    this.fog.color.copy(this.sky);
    this.fog.far += ((outdoors ? sky.distance / v.profile.haze : 900) - this.fog.far) * alpha;
    this.fog.near += (this.fog.far * (outdoors ? sky.fogStart : .23) - this.fog.near) * alpha;
    v.scene.fog = this.fog;
    const focus = target ?? this.origin;
    v.daylight.update(v.camera, v.controls.target, v.sun, v.fill, sky, alpha, outdoors ? this.sky : undefined);
    v.surfaces.update(weather === 'rain', dt, this.firstFrame,
      cfg.reflections ? v.profile.reflection : 0, this.sky, v.fill);
    this.firstFrame = false;
    this.sound?.update(
      v.camera.position,
      v.camera.getWorldDirection(this.direction),
      this.source,
      this.speed,
      this.driving && running,
      this.wheels, time, this.forward,
    );
    const wet = weather === 'rain' || this.surface?.wet;
    if (!this.driving && this.grounded) {
      this.stepDistance += elapsed * this.speed;
      if (this.stepDistance >= 1.55) {
        this.stepDistance %= 1.55;
        this.sound?.play(wet ? 'splash' : 'step', this.source, this.surface?.pitch);
      }
    }
    this.flash = Math.max(0, this.flash - elapsed);
    if (!cfg.particles) {
      for (const spray of Object.values(effects)) spray.clear();
      return;
    }
    const moving = !(this.driving && this.wheels) && this.speed > (this.driving ? 4 : 1) && (this.driving || this.grounded);
    const point = this.driving ? this.exhaust : this.source;
    effects.dust.update(elapsed, point, moving && !wet ? (this.drift ? 130 : this.driving ? 25 : 5) * (this.surface?.dust ?? 1) : 0);
    effects.splash.update(elapsed, point, moving && wet ? 70 : 0);
    effects.smoke.update(elapsed, this.exhaust, this.driving ? 14 : 0);
    effects.sparks.update(elapsed, this.source, this.flash > 0 ? 420 * (this.surface?.sparks ?? 1) : 0);
    effects.rain.update(elapsed, focus, sky.rain);
  }
}
