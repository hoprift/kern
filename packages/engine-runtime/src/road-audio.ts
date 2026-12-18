import { MATERIALS } from './materials.ts';
import type { TyreContact } from './tyres.ts';

const clamp = (x: number) => Math.min(1, Math.max(0, x));

// Contact weights drive the mix independently of renderer quality and particle settings.
export class RoadMix {
  asphalt = 0;
  grass = 0;
  sand = 0;
  water = 0;
  squeal = 0;
  thump = 0;
  private time = -1;
  private load = 0;
  private flight = 0;
  private cooldown = 0;

  reset() {
    this.time = -1;
    this.load = this.flight = this.cooldown = 0;
    this.asphalt = this.grass = this.sand = this.water = this.squeal = this.thump = 0;
  }

  sample(time: number, speed: number, wheels: readonly TyreContact[]) {
    this.thump = 0;
    if (time === this.time) return;
    const dt = time - this.time;
    const continuous = this.time >= 0 && dt > 0 && dt <= .2;
    if (!continuous) this.reset();
    this.time = time;
    let load = 0, asphalt = 0, grass = 0, sand = 0, water = 0, squeal = 0;
    for (const c of wheels) {
      if (c.load <= 0) continue;
      load += c.load;
      if (c.surface === MATERIALS.grass) grass += c.load;
      else if (c.surface === MATERIALS.sand) sand += c.load;
      else asphalt += c.load;
      water += c.wet * c.load;
      const slide = clamp(Math.max((c.slip - 1) / 4, (c.brake - 6) / 7));
      squeal += slide * c.load * (c.loose ? .08 : 1) * (1 - .7*c.wet);
    }
    const roll = clamp(speed/24) ** .65 / Math.max(1,load);
    this.asphalt = asphalt*roll;
    this.grass = grass*roll;
    this.sand = sand*roll;
    this.water = water*roll;
    this.squeal = squeal*clamp((speed-1)/5) / Math.max(1,load);
    if (continuous) {
      this.cooldown = Math.max(0,this.cooldown-dt);
      if (load <= .01) this.flight += dt;
      else {
        const landing = this.flight >= .06 ? clamp(.17 + .65*this.flight + .09*load) : 0;
        const bump = clamp((load-this.load-.75)/4) * .55;
        if (this.cooldown === 0 && (landing || (speed > 1 && bump))) {
          this.thump = Math.max(landing,bump);
          this.cooldown = .16;
        }
        this.flight = 0;
      }
    }
    this.load = load;
  }
}

// One looping noise source feeds a fixed bank of filters at the vehicle panner.
export class RoadAudio {
  private mix = new RoadMix();
  private ctx: AudioContext;
  private noise: AudioBufferSourceNode;
  private layers: { filter: BiquadFilterNode; volume: GainNode }[] = [];
  private active = false;

  constructor(ctx: AudioContext, output: AudioNode) {
    this.ctx = ctx;
    const buffer = ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 99;
    for (let i=0;i<data.length;i++) {
      seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
      data[i] = seed/2147483648-1;
    }
    this.noise = ctx.createBufferSource();
    this.noise.buffer = buffer;
    this.noise.loop = true;
    for (const q of [1.4,.65,1.1,.8,24,2.4]) {
      const filter = ctx.createBiquadFilter(), volume = ctx.createGain();
      filter.type = 'bandpass';
      filter.Q.value = q;
      volume.gain.value = 0;
      this.noise.connect(filter).connect(volume).connect(output);
      this.layers.push({filter,volume});
    }
    this.noise.start();
  }

  private layer(i:number, hz:number, level:number) {
    const {filter,volume} = this.layers[i], now = this.ctx.currentTime;
    filter.frequency.setTargetAtTime(hz,now,.045);
    volume.gain.setTargetAtTime(level,now,.028);
  }

  update(time:number, speed:number, wheels:readonly TyreContact[], gain:number) {
    this.active = true;
    const m = this.mix;
    m.sample(time,speed,wheels);
    const v = Math.min(55,speed);
    this.layer(0,140+v*9,m.asphalt*.44*gain);
    this.layer(1,380+v*12,m.grass*.29*gain);
    this.layer(2,1150+v*22,m.sand*.23*gain);
    this.layer(3,3200+v*42,m.water*.2*gain);
    this.layer(4,720+v*5+260*m.squeal,m.squeal*1.35*gain);
    if (m.thump) {
      const t = this.ctx.currentTime, {filter,volume} = this.layers[5];
      filter.frequency.setValueAtTime(115+65*m.thump,t);
      filter.frequency.exponentialRampToValueAtTime(58,t+.14);
      volume.gain.cancelScheduledValues(t);
      volume.gain.setTargetAtTime(2.2*m.thump*gain,t,.003);
      volume.gain.setTargetAtTime(0,t+.014,.04);
    }
  }

  reset() {
    if (!this.active) return;
    this.active = false;
    this.mix.reset();
    const t = this.ctx.currentTime;
    for (const {volume} of this.layers) {
      volume.gain.cancelScheduledValues(t);
      volume.gain.setTargetAtTime(0,t,.008);
    }
  }

  dispose() {
    this.noise.stop();
    this.noise.disconnect();
    for (const {filter,volume} of this.layers) {
      filter.disconnect();
      volume.disconnect();
    }
  }
}
