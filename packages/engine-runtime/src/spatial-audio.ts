import type { Settings } from './controls.ts';
import { MIXES, SOUNDS } from './environment.ts';
import { RoadAudio } from './road-audio.ts';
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
  private motor = this.ctx.createOscillator();
  private volume = this.ctx.createGain();
  private emitter = this.ctx.createPanner();
  private road?: RoadAudio;
  private roadGain = 0;
  private disposed = false;

  constructor() {
    this.master.connect(this.ctx.destination);
    this.volume.gain.value = 0;
    this.motor.type = 'triangle';
    this.motor.connect(this.volume).connect(this.emitter).connect(this.master);
    this.emitter.refDistance = 4;
    this.motor.start();
  }

  configure(cfg: Settings) {
    this.master.gain.setTargetAtTime(cfg.volume, this.ctx.currentTime, 0.025);
    this.motorGain = MIXES[cfg.mix].motor;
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

  resetRoad() { this.road?.reset(); }

  update(p: Point, d: Point, car: Point, speed: number, active: boolean,
    wheels?: readonly TyreContact[], time = 0) {
    const l = this.ctx.listener,
      t = this.ctx.currentTime;
    l.setPosition(p.x, p.y, p.z);
    l.setOrientation(d.x, d.y, d.z, 0, 1, 0);
    this.emitter.setPosition(car.x, car.y, car.z);
    this.motor.frequency.setTargetAtTime(45 + speed * 3, t, 0.08);
    this.volume.gain.setTargetAtTime(active ? 0.085 * this.motorGain : 0, t, 0.035);
    if (active && wheels && this.roadGain) {
      this.road ??= new RoadAudio(this.ctx,this.emitter);
      this.road.update(time,speed,wheels,this.roadGain);
    } else this.resetRoad();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.road?.dispose();
    this.motor.stop();
    this.motor.disconnect();
    this.volume.disconnect();
    this.emitter.disconnect();
    this.master.disconnect();
    void this.ctx.close();
  }
}
