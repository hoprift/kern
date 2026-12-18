// Acoustic ratios for the Playground. These never feed back into vehicle physics.
const limits = [11, 19, 29, 39, 55];
const unit = (value: number) => Math.min(1, Math.max(0, value));

export class MotorState {
  gear = 1;
  rpm = 850;
  load = 0;
  shift = 0;
  reverse = 0;
  private previous = 0;
  private last = -1;

  reset() {
    this.last = -1;
    this.gear = 1;
    this.rpm = 850;
    this.load = this.shift = this.reverse = this.previous = 0;
  }

  sample(time: number, forward: number) {
    if (time === this.last) return;
    const dt = time - this.last;
    const continuous = this.last >= 0 && dt > 0 && dt <= .25;
    if (!continuous) this.reset();
    const speed = Math.abs(forward);
    const old = this.gear;
    if (forward < -.45 || (old < 0 && forward < -.1)) this.gear = -1;
    else {
      this.gear = Math.max(1, old);
      while (this.gear < limits.length && speed >= limits[this.gear-1]) this.gear++;
      while (this.gear > 1 && speed < limits[this.gear-2] - 2.2) this.gear--;
    }
    const acceleration = continuous ? (speed-this.previous)/dt : 0;
    const demand = unit(acceleration/10 + .22*unit(speed/25));
    this.load += (demand-this.load)*(continuous ? 1-Math.exp(-dt*12) : 1);
    this.shift = continuous && old > 0 && this.gear !== old && this.gear > 0
      ? 1 : continuous ? Math.max(0, this.shift-dt*6) : 0;
    this.reverse = this.gear < 0 ? unit(speed/6) : 0;
    const ratio = unit(speed/(this.gear < 0 ? 14 : limits[this.gear-1]));
    const idle = (1-ratio)*(18*Math.sin(time*9)+11*Math.sin(time*17));
    const target = 850 + idle + 5200*ratio + 290*this.load;
    this.rpm += (target-this.rpm)*(continuous ? 1-Math.exp(-dt*17) : 1);
    this.previous = speed;
    this.last = time;
  }
}

// The low crank pulse, firing harmonics and reverse whine share one panner.
export class MotorAudio {
  readonly state = new MotorState();
  private ctx: BaseAudioContext;
  private layers: { source: OscillatorNode; volume: GainNode }[] = [];
  private active = false;

  constructor(ctx: BaseAudioContext, output: AudioNode) {
    this.ctx = ctx;
    for (const harmonics of [[0,.5,.92,.16,.29,.12,.08],[0,.28,.66,.42,.3,.14,.12,.07],[0,1,.22,.07]]) {
      const source = ctx.createOscillator(), volume = ctx.createGain();
      source.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length),Float32Array.from(harmonics)));
      volume.gain.value = 0;
      source.connect(volume).connect(output);
      source.start();
      this.layers.push({source,volume});
    }
  }

  private layer(i:number, hz:number, level:number) {
    const {source,volume} = this.layers[i], now = this.ctx.currentTime;
    source.frequency.setTargetAtTime(hz,now,.018);
    volume.gain.setTargetAtTime(level,now,.022);
  }

  update(time:number, forward:number, gain:number) {
    this.active = true;
    const state = this.state;
    state.sample(time,forward);
    const hz = state.rpm/60;
    const amplitude = gain * (1-.58*state.shift);
    this.layer(0,hz,amplitude*(.064+.052*state.load));
    this.layer(1,2*hz,amplitude*(.018+.12*state.load));
    this.layer(2,240+Math.min(16,Math.abs(forward))*46,gain*.047*state.reverse);
  }

  reset() {
    if (!this.active) return;
    this.active = false;
    this.state.reset();
    for (const {volume} of this.layers) volume.gain.setTargetAtTime(0,this.ctx.currentTime,.009);
  }

  dispose() {
    for (const {source,volume} of this.layers) {
      source.stop();
      source.disconnect();
      volume.disconnect();
    }
  }
}

// Keep quiet signals linear and round off peaks before the destination.
export function outputCurve() {
  const curve = new Float32Array(4097);
  for (let i=0;i<curve.length;i++) {
    const x = 2*i/(curve.length-1)-1;
    curve[i] = Math.abs(x) <= .72 ? x : Math.sign(x)*(.72+.24*Math.tanh((Math.abs(x)-.72)/.24));
  }
  return curve;
}
