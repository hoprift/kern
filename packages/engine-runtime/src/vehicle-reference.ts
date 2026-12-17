// TypeScript reference implementation of the Rust vehicle model
// (crates/engine-core/src/vehicle.rs, `step_vehicle` + Euler position
// integration in `Engine::step`). Same formulas, same order.
//
// Differences by design: JS computes in f64, Rust in f32, and Math.sin/
// cos/tan/exp differ from Rust's libm in the last bits. Results therefore
// agree closely but not bit-exactly; comparisons use tolerances.

import { VEHICLE_PARAMS } from './vehicle-params.ts';

/** Test oracle for valid road_tick packets, including shift and countersteer transients. */
export function referenceRoadTick(row: Float64Array) {
  const [d,x,v,lat,yaw,rate,oldSteer,oldSlip,load,oldLock,oldKick,oldDir,oldGear,oldShift,held,turbo,
    accel,brake,top,grip,response,drift,rough,aero,input,throttle,pedal,button,curve,grade,mu,drag,pull,left,right,pace] = row
  const dt=1/120
  const damp=(a:number,b:number,k:number)=>a+(b-a)*(1-Math.exp(-k*dt))
  const clamp=(a:number,min:number,max:number)=>Math.max(min,Math.min(max,a))
  function smooth(a:number,b:number,c:number) {
    const t=clamp((a-b)/(c-b),0,1)
    return t*t*(3-2*t)
  }
  let gear=!v && pedal && !throttle && !held ? -1 : oldGear
  const rev=gear<0, sign=rev?-1:1, braking=rev?throttle:pedal, gas=braking?0:rev?pedal:throttle
  const hand=button && v>13
  let shift=Math.max(0,oldShift-dt)
  const [fuel,cap,buttonNitro,height,vertical,flying,lip,gravity,dx,impulse,back,hard]=row.subarray(36)
  const free=turbo>0&&gas&&!rev
  const manual=buttonNitro&&fuel&&!free&&!rev&&!braking&&!flying
  const thrust=!gas&&!manual?-5.6:shift>=.085?-6:accel*(1-.82*(v/74)**1.55)*(manual?1:gas)
  const dv=rev?(braking?-brake*braking:gas?accel*gas+9.81*grade:-7):
    braking?-brake*braking*Math.sqrt(mu):thrust+(manual?18:free?11:-Math.max(0,v-top)*2.7)-9.81*grade
  const loss=Math.abs(oldSlip)*(gas?3.2:8)*(.88+.12*smooth(Math.abs(oldSlip),.7,.95))
  let speed=flying?v:clamp(v+dt*(dv-loss-drag),0,rev?12:manual?cap:Math.max(top,v-10*dt))
  const gears=[0,17,30,44,59]
  if(rev){if(!speed&&!gas)gear=1}
  else if(gear<5 && speed>=gears[gear]){gear++;shift=.17}
  else if(gear>1 && speed<gears[gear-1]-2.5){gear--;shift=.14}
  const straight=(1-smooth(Math.abs(curve),.001,.004))*(1-smooth(Math.abs(oldSlip),.05,.2))
  const factor=input*oldSteer<0||input*oldSlip<-.1?(Math.abs(oldSlip)>.2?2.45:1.65+.5*straight):
    !input?1.35:Math.abs(oldSteer)<.24&&v>32?.72+.38*straight:1
  const steer=damp(oldSteer,input,response*factor*(1.15-.32*Math.min(1,v/75)))
  const transfer=damp(load,clamp((v-speed)/(16*dt),-1,1),9), nose=.5+.115*transfer
  const adhesion=grip*(mu+(1-mu)*rough)*(1+aero*(speed/74)**2)
  const power=gas?Math.max(0,(speed-v)/dt):0
  const circle=(limit:number,n:number)=>Math.sqrt(Math.max(limit**2-n**2,(.32*limit)**2))
  const front=circle(adhesion*nose,.61*braking*brake+.38*power)
  const rear=circle(adhesion*(1-nose),.39*braking*brake+.62*power)
  const initiate=hand && Math.abs(steer)>.16 && !rev
  let direction=initiate?Math.sign(steer):oldDir
  const catching=steer*oldSlip<-.055 && direction!==Math.sign(steer)
  const kick=catching&&Math.abs(steer)>.52?0:Math.max(0,(initiate?.16:oldKick)-dt)
  let target=0
  if(kick)target=direction*(hand?.91+.06*gas:.54+.22*gas)
  else if(direction && Math.abs(curve)>.003 && gas && Math.abs(oldSlip)>.28 && Math.abs(steer)>.08 && !catching)
    target=direction*gas*(.46+.37*Math.abs(steer))*drift
  else direction=0
  const slip=damp(oldSlip,target,catching||target*oldSlip<0?12:kick?7:4.7/drift)
  const bias=slip*.63, lock=damp(oldLock,bias,response*.55)
  const path=Math.atan2(lat,Math.max(12,speed)), axle=1.35*(sign*rate-curve*speed)/Math.max(12,speed)
  const turn=steer*(.27-.08*smooth(speed,10,65)), beta=sign*yaw-path-.14*3.85*lat/adhesion
  const f=front*Math.tanh((beta-axle+turn-lock*.84)*10)
  const r=rear*Math.tanh((beta+axle+turn*.62-lock*.82)*10)*(1-.68*Math.abs(slip))
  const k=response*(catching?1.45:1)
  const omega=rate+dt*(sign*((f-r)*.5+(path*.88+bias+steer*.078-sign*yaw)*k*k)-1.6*k*rate)
  const angle=clamp(yaw+dt*omega,-1.05,1.05), demand=curve*speed*speed
  const max=Math.min(32,speed)
  let lateral=clamp(lat+dt*(demand+Math.min(1,speed/12)*(f+r+pull)),-max,max)
  const excess=Math.max(0,Math.abs(demand)-front-rear)
  speed=Math.max(0,speed-dt*(.39*excess+Math.min(11,.9*excess)))
  const margin=Math.min(Math.abs(Math.sin(angle))*1.6,(right-left)*.4)
  const next=x+lateral*dt, offset=clamp(next,left+margin,right-margin)
  if(next!==offset){speed*=1-.65*smooth(Math.abs(lateral),1.5,12);lateral=clamp(-.1*lateral,-2.7,2.7)}
  const distance=d+sign*Math.sqrt(Math.max(speed**2-lateral**2,.4*speed**2))*dt*(rev?1:pace)/clamp(1+curve*offset,.84,1.16)
  row.set([distance,offset,speed,lateral,angle,omega,steer,slip,transfer,lock,kick,direction,gear,shift,pedal,braking?0:Math.max(0,turbo-dt)])
  if(row.length===48){
    if(manual)row[36]=Math.max(0,fuel-29*dt)
    if(flying||(lip>=0&&lip<6&&distance-d>lip)){
      row[40]=(flying?vertical:speed*.16)-gravity*dt
      row[39]=Math.max(0,(flying?height:1.6)+row[40]*dt)
      row[41]=+(row[39]>0)
    }else row[39]=1.6*clamp(1-(lip-distance+d)/20,0,1)**2
    if(dx||impulse||back||hard){
      row[0]-=speed?sign*back:0
      row[2]=clamp(speed+sign*impulse,0,rev?12:manual||free?cap:Math.max(speed,top))
      const side=Math.sign(dx), closing=-side*lateral
      if(dx){
        row[1]=clamp(offset+dx,left,right)
        const blocked=dx>0?row[1]>=right:row[1]<=left
        row[3]=side*Math.max(side*lateral,blocked?0:Math.min(1.6,Math.abs(dx)*2),
          blocked||closing<=0?0:Math.min(2.6,.45+closing*.18))
      }
      for(let i=0;i<hard+Number(closing>5);i++){
        row[7]*=.25;row[9]*=.25;row[10]=row[11]=0
      }
      if(hard&&impulse>0)row[5]+=clamp((dx||steer)*impulse*.06,-1,1)
    }
    row.fill(0,44)
  }
}

export const HANDBRAKE = 1;

/** Struct-of-arrays state for `count` vehicles (cache friendly, no objects per tick). */
export class ReferenceVehicles {
  readonly count: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly vx: Float64Array;
  readonly vz: Float64Array;
  readonly yaw: Float64Array;
  readonly steer: Float64Array;
  readonly yawRate: Float64Array;
  readonly forwardSpeed: Float64Array;
  readonly lateralSpeed: Float64Array;
  readonly drifting: Uint8Array;
  private readonly p: Float64Array;

  constructor(count: number, params: ArrayLike<number>) {
    this.count = count;
    this.x = new Float64Array(count);
    this.z = new Float64Array(count);
    this.vx = new Float64Array(count);
    this.vz = new Float64Array(count);
    this.yaw = new Float64Array(count);
    this.steer = new Float64Array(count);
    this.yawRate = new Float64Array(count);
    this.forwardSpeed = new Float64Array(count);
    this.lateralSpeed = new Float64Array(count);
    this.drifting = new Uint8Array(count);
    if (params.length !== VEHICLE_PARAMS.length) throw new Error('wrong parameter count');
    this.p = Float64Array.from(params);
  }

  place(i: number, x: number, z: number, yaw: number): void {
    this.x[i] = x;
    this.z[i] = z;
    this.yaw[i] = yaw;
  }

  /** One fixed tick for all vehicles with the same input. */
  step(inX: number, inY: number, actions: number, dt: number, surface?:{friction?:number;rollingResistance?:number}): void {
    // InputState::with_actions: clamp axis length to 1.
    const len = Math.hypot(inX, inY);
    if (len > 1) {
      inX /= len;
      inY /= len;
    }
    const [maxSpeed, engineAccel, brakeDecel, reverseAccel, maxReverse, rolling, drag, handbrakeDecel,
      wheelbase, maxSteer, steerFalloff, steerRate, grip0, driftGrip, slipThreshold, slideFactor, yawBoost] = this.p;
    const throttle = Math.max(inY, 0);
    const brake = Math.max(-inY, 0);
    const steerInput = Math.min(1, Math.max(-1, inX));
    const handbrake = (actions & HANDBRAKE) !== 0;

    for (let i = 0; i < this.count; i++) {
      let vx = this.vx[i];
      let vz = this.vz[i];
      let yaw = this.yaw[i];

      // 1. steering
      const speedBefore = vx * Math.sin(yaw) + vz * Math.cos(yaw);
      const limit = maxSteer / (1 + Math.abs(speedBefore) / steerFalloff);
      const maxDelta = steerRate * dt;
      const steer = this.steer[i] + Math.min(maxDelta, Math.max(-maxDelta, steerInput * limit - this.steer[i]));

      // 2. yaw
      let yawRate = (-speedBefore * Math.tan(steer)) / wheelbase;
      if (handbrake) yawRate *= 1 + yawBoost;
      yaw += yawRate * dt;

      // 3. decompose in new frame
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const sx = Math.cos(yaw);
      const sz = -Math.sin(yaw);
      let vf = vx * fx + vz * fz;
      let vs = vx * sx + vz * sz;

      // 4. longitudinal
      let accel = 0;
      let braking = 0;
      if (throttle > 0) {
        if (vf < -0.5) braking += brakeDecel * throttle;
        else accel += engineAccel * throttle * Math.max(1 - vf / maxSpeed, 0);
      }
      if (brake > 0) {
        if (vf > 0.5) braking += brakeDecel * brake;
        else if (vf > -maxReverse) accel -= reverseAccel * brake;
      }
      if (handbrake) braking += handbrakeDecel;
      braking += surface?.rollingResistance===undefined?rolling:9.81*surface.rollingResistance;
      accel -= drag * vf * Math.abs(vf);
      vf += accel * dt;
      const dv = braking * dt;
      vf = vf > 0 ? Math.max(vf - dv, 0) : Math.min(vf + dv, 0);
      if (brake > 0) vf = Math.max(vf, -maxReverse);
      if (throttle === 0 && brake === 0 && Math.abs(vf) < 0.05) vf = 0;

      // 5. lateral grip
      let grip = handbrake ? driftGrip : grip0;
      const sliding = handbrake || Math.abs(vs) > slipThreshold;
      if (sliding && !handbrake) grip *= slideFactor;
      grip *= surface?.friction??1;
      vs *= Math.exp(-grip * dt);

      vx = fx * vf + sx * vs;
      vz = fz * vf + sz * vs;

      // Engine::step integrates position after the vehicle update.
      this.x[i] += vx * dt;
      this.z[i] += vz * dt;
      this.vx[i] = vx;
      this.vz[i] = vz;
      this.yaw[i] = yaw;
      this.steer[i] = steer;
      this.yawRate[i] = yawRate;
      this.forwardSpeed[i] = vf;
      this.lateralSpeed[i] = vs;
      this.drifting[i] = sliding ? 1 : 0;
    }
  }
}
