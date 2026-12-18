import type { Settings } from './controls.ts';
import { MIXES, SOUNDS } from './environment.ts';
import { RoadAudio } from './road-audio.ts';
import { MotorAudio, outputCurve } from './motor-audio.ts';
import type { TyreContact } from './tyres.ts';

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Lazily constructed from a user gesture. Source positions are in world metres. */
export class SpatialAudio {
  private ctx = new AudioContext();
  private master = this.ctx.createGain();
  private voices = 0;
  private eventGain = 1;
  private motorGain = 1;
  private motor?: MotorAudio;
  private limiter = this.ctx.createWaveShaper();
  private emitter = this.ctx.createPanner();
  private road?: RoadAudio;
  private roadGain = 0;
  private disposed = false;

  constructor() {
    this.limiter.curve = outputCurve();
    this.master.connect(this.limiter).connect(this.ctx.destination);
    this.emitter.connect(this.master);
    this.emitter.refDistance = 4;
  }

  configure(cfg: Settings) {
    this.master.gain.setTargetAtTime(cfg.volume, this.ctx.currentTime, 0.025);
    this.motorGain = cfg.motorVolume * MIXES[cfg.mix].motor;
    if (!this.motorGain) this.motor?.reset();
    this.eventGain = MIXES[cfg.mix].events;
    this.roadGain = cfg.roadVolume * this.eventGain;
    if (!this.roadGain) this.resetRoad();
  }

  resume() {
    return this.ctx.resume();
  }

  play(name: keyof typeof SOUNDS, p: Point, pitch = 1) {
    if (this.voices >= 16) return;
    this.voices++;
    const { hz, decay, gain } = SOUNDS[name];
    const c = this.ctx,
      t = c.currentTime;
    const source = c.createOscillator(),
      envelope = c.createGain(),
      pan = c.createPanner();
    pan.setPosition(p.x, p.y, p.z);
    pan.refDistance = 3;
    source.type = 'triangle';
    source.frequency.setValueAtTime(hz * pitch, t).exponentialRampToValueAtTime(30, t + decay);
    envelope.gain.setValueAtTime(gain * this.eventGain, t).exponentialRampToValueAtTime(0.0001, t + decay);
    source.connect(envelope).connect(pan).connect(this.master);
    source.onended = () => {
      this.voices--;
      source.disconnect();
      envelope.disconnect();
      pan.disconnect();
    };
    source.start(t);
    source.stop(t + decay);
  }

  private resetRoad() { this.road?.reset(); }

  resetVehicle() {
    this.motor?.reset();
    this.resetRoad();
  }

  update(p: Point, d: Point, car: Point, speed: number, active: boolean,
    wheels?: readonly TyreContact[], time = this.ctx.currentTime, forward = speed) {
    const l = this.ctx.listener;
    l.setPosition(p.x, p.y, p.z);
    l.setOrientation(d.x, d.y, d.z, 0, 1, 0);
    this.emitter.setPosition(car.x, car.y, car.z);
    if (active && this.motorGain) {
      this.motor ??= new MotorAudio(this.ctx,this.emitter);
      this.motor.update(time,forward,this.motorGain);
    } else this.motor?.reset();
    if (active && wheels && this.roadGain) {
      this.road ??= new RoadAudio(this.ctx,this.emitter);
      this.road.update(time,speed,wheels,this.roadGain);
    } else this.resetRoad();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.road?.dispose();
    this.motor?.dispose();
    this.limiter.disconnect();
    this.emitter.disconnect();
    this.master.disconnect();
    void this.ctx.close();
  }
}
