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
  private wind?:{source:AudioBufferSourceNode;filter:BiquadFilterNode;level:GainNode}
  private beat=-1
  private musicBus?:GainNode
  private send?:GainNode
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

  // One filtered noise loop per session, silent outside an active outdoor mission.
  // One short note per beat. Paused frames never queue catch-up notes.
  music(seconds:number,danger:boolean,volume:number,echo:boolean){
    const c=this.ctx
    if(!this.musicBus){
      const bus=this.musicBus=c.createGain(),delay=c.createDelay(),send=this.send=c.createGain()
      delay.delayTime.value=.21
      bus.connect(this.master)
      bus.connect(send).connect(delay).connect(this.master)
    }
    const now=c.currentTime,beat=Math.floor(seconds*3)
    this.musicBus.gain.setTargetAtTime(volume*this.eventGain*.065,now,.08)
    this.send!.gain.setTargetAtTime(echo?.32:0,now,.05)
    if(!volume||beat===this.beat)return
    this.beat=beat
    const osc=c.createOscillator(),gain=c.createGain()
    osc.frequency.value=(danger?[110,165,130.81,164.81,98,146.83,123.47,146.83]:[146.83,220,293.66,329.63,196,246.94,293.66,220])[beat%8]
    osc.type=danger?'triangle':'sine'
    gain.gain.setValueAtTime(0,now)
    gain.gain.linearRampToValueAtTime(.8,now+.03)
    gain.gain.exponentialRampToValueAtTime(.001,now+.55)
    osc.connect(gain).connect(this.musicBus)
    osc.start(now)
    osc.stop(now+.56)
  }

  ambience(hz:number,rain:boolean){
    if(this.disposed||(!hz&&!this.wind))return
    const c=this.ctx
    if(!this.wind){
      const source=c.createBufferSource(),filter=c.createBiquadFilter(),level=c.createGain()
      const buffer=c.createBuffer(1,c.sampleRate*3,c.sampleRate)
      const samples=buffer.getChannelData(0)
      let seed=127
      for(let i=0;i<samples.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        samples[i]=seed/2147483648-1
      }
      source.buffer=buffer
      source.loop=true
      filter.type='lowpass'
      level.gain.value=0
      source.connect(filter).connect(level).connect(this.master)
      source.start()
      this.wind={source,filter,level}
    }
    const {filter,level}=this.wind
    filter.frequency.setTargetAtTime(rain?2500:hz||300,c.currentTime,.25)
    level.gain.setTargetAtTime(hz?this.eventGain*(rain?.085:.055):0,c.currentTime,.18)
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
    this.wind?.source.stop()
    this.wind?.source.disconnect()
    this.wind?.filter.disconnect()
    this.wind?.level.disconnect()
    this.road?.dispose();
    this.motor?.dispose();
    this.limiter.disconnect();
    this.emitter.disconnect();
    this.master.disconnect();
    void this.ctx.close();
  }
}
