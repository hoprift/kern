// TypeScript reference implementation of the Rust vehicle model
// (crates/engine-core/src/vehicle.rs, `step_vehicle` + Euler position
// integration in `Engine::step`). Same formulas, same order.
//
// Differences by design: JS computes in f64, Rust in f32, and Math.sin/
// cos/tan/exp differ from Rust's libm in the last bits. Results therefore
// agree closely but not bit-exactly; comparisons use tolerances.

import { VEHICLE_PARAMS } from './vehicle-params.ts';

/** Position and velocity at a closed rail crossing in a road_events packet. */
export function referenceRailStop(row: Float64Array) {
  if(row[66]===2){row[0]=row[64];row[2]=0}
}

/** Powered movement before course limits and exit assistance. */
export function referencePower(v:number, rocket:boolean, gas:number, brake:number) {
  return rocket ? 100 : brake ? Math.max(0,v-32/120) :
    gas ? Math.max(v,Math.min(78,v+55*gas/120)) : Math.max(0,v-6/120)
}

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
  let shift=Math.max(0,oldShift-dt)
  const [fuel,cap,buttonNitro,height,vertical,flying,lip,gravity,dx,impulse,back,hard]=row.subarray(36)
  const track=row.length===80
  const hand=button && v>13 && !flying
  const burnout=track&&!rev&&!flying&&v<2&&button&&gas
  let assist=0,loaded=false
  if(track){
    const over=v-row[48]
    row[49]=braking>=.65||rev||flying?0:Math.max(smooth(over,0,3),row[49]-.72*dt)
    assist=Math.max(row[49],.55*smooth(over,-4,4))
    loaded=assist>.3||row[53]>0&&Math.abs(curve)*v*v>grip*.86
    for(const i of [51,56,60,68])row[i]=Math.max(0,row[i]-dt*(i===60?2.8:1))
  }
  const free=!burnout&&turbo>0&&gas&&!rev&&(!track||!loaded&&!flying&&row[51]<.25)
  const manual=!burnout&&buttonNitro&&fuel&&!free&&!rev&&!braking&&!flying&&(!track||row[51]<.25)
  const thrust=(!gas&&!manual||row[51]>=.48)?-5.6:shift>=.085?-6:accel*(1-.82*(v/74)**1.55)*(manual?1:gas)
  const drive=thrust+(track&&!manual&&!free&&row[51]<.48?4*clamp(row[79],0,1)*gas:0)+(manual?18:free?row[78]?15:11:0)
  const dv=rev?(braking?-brake*braking:gas?accel*gas+9.81*grade:-7):
    braking?-Math.max(brake*braking*Math.sqrt(mu),10*assist):(manual?drive:drive*(1-assist)-10*assist)-9.81*grade-(manual||free?0:Math.max(0,v-top)*2.7)
  const loss=Math.abs(oldSlip)*(gas?3.2:8)*(.88+.12*smooth(Math.abs(oldSlip),.7,.95))
  let speed=burnout?0:track&&rev?clamp(v+dt*dv,0,12):flying?v:clamp(v+dt*(dv-loss-drag),0,rev?12:manual?cap:Math.max(top,v-10*dt))
  const gears=[0,17,30,44,59]
  if(rev){if(!speed&&!gas)gear=1}
  else if(!burnout&&!flying&&gear<5 && speed>=gears[gear]){gear++;shift=.17}
  else if(!burnout&&!flying&&gear>1 && speed<gears[gear-1]-2.5){gear--;shift=.14}
  const straight=(1-smooth(Math.abs(curve),.001,.004))*(1-smooth(Math.abs(oldSlip),.05,.2))
  const factor=input*oldSteer<0||input*oldSlip<-.1?(Math.abs(oldSlip)>.2?2.45:1.65+.5*straight):
    !input?1.35:Math.abs(oldSteer)<.24&&v>32?.72+.38*straight:1
  let steer=damp(oldSteer,input,response*factor*(1.15-.32*Math.min(1,v/75)))
  const transfer=damp(load,clamp((v-speed)/(16*dt),-1,1),9), nose=.5+(.115+.012*Math.max(0,transfer))*transfer
  const adhesion=grip*(mu+(1-mu)*rough)*(1+aero*(speed/74)**2)
  const power=gas?Math.max(0,(speed-v)/dt):0
  const circle=(limit:number,n:number)=>Math.sqrt(Math.max(limit**2-n**2,(.32*limit)**2))
  const normal=adhesion*(1-.32*(row[60]||0))
  const front=circle(normal*nose,.61*braking*brake+.38*power)
  const rear=circle(normal*(1-nose),.39*braking*brake+.62*power)
  const into=track&&oldDir*curve<-.003&&Math.abs(oldSlip)>.2
  const opposite=into&&input*oldDir<-.08
  if(track)row[54]=opposite?row[54]+dt:0
  const trim=opposite&&row[54]<(hand?.23:.42)
  const flick=track&&steer*row[73]<-.19&&speed>19&&Math.abs(lat)>5.5&&(!oldDir||hand)&&!row[52]
  const lift=track&&row[74]>.65&&!gas&&!braking&&Math.abs(steer)>.55&&speed>24
  const punch=track&&row[75]>.09&&gas>.75&&gas*Math.abs(steer)*smooth(Math.abs(curve*speed*speed)/adhesion,.52,.9)>.65
  if(track){row[73]=damp(row[73],steer,3.8);row[74]=gas;row[75]=gas||braking?0:row[75]+dt}
  const initiate=(hand||flick||lift||punch)&&Math.abs(steer)>.16&&!rev&&!trim&&
    (!track||!flying&&!row[56]&&(!into||input*steer>0))&&(steer*oldSlip>=-.055||hand||flick)
  let direction=initiate?Math.sign(steer):oldDir
  const catching=steer*oldSlip<-.055 && direction!==Math.sign(steer)&&(!into||opposite)
  let kick=catching&&Math.abs(steer)>.52?0:Math.max(0,(!initiate?oldKick:hand?.16:flick?.24:lift?.14:.08)-dt)
  let target=0
  if(trim)target=direction*.38*gas
  else if(kick)target=direction*(hand?.91+.06*gas:.54+.22*gas)
  else if(direction && Math.abs(curve)>.003 && gas && Math.abs(oldSlip)>.28 && (Math.abs(steer)>.08||into&&Math.abs(input)>.08) && (!catching||track&&Math.abs(steer)<.52))
    target=direction*gas*(catching?.4:.46+.37*Math.abs(steer))*drift
  else direction=0
  let slip=damp(oldSlip,track&&flying?oldSlip:target,trim||catching||target*oldSlip<0?12:kick?7:(row[50]?2.45:4.7)/drift)
  if(track)row[55]=damp(row[55],+(Math.abs(slip)>.92&&gas>.9&&steer*oldSlip>=-.055),catching?10:2.8)
  const bias=slip*(.63+.08*(row[55]||0))
  let lock=damp(oldLock,bias,response*.55)
  const path=Math.atan2(lat,Math.max(12,speed)), axle=1.35*(sign*rate-curve*speed)/Math.max(12,speed)
  const turn=steer*(.27-.08*smooth(speed,10,65)), beta=sign*yaw-path-.14*(row[50]?1.55:3.85)*lat/adhesion
  const f=front*Math.tanh((beta-axle+turn-lock*.84)*10)
  const r=rear*Math.tanh((beta+axle+turn*.62-lock*.82)*10)*(1-.68*Math.abs(slip)-.12*(row[55]||0))
  const k=response*(trim||catching?1.45:1)
  let omega=track&&flying?damp(rate,0,4):rate+dt*(sign*((f-r)*.5+(path*.88+bias+steer*.078-sign*yaw)*k*k)-1.6*k*rate)
  let angle=clamp(yaw+dt*omega,-1.05,1.05), demand=curve*speed*speed
  const max=Math.min(32,speed)
  let force=Math.min(1,speed/12)*(f+r+pull)
  if(track){
    const bend=smooth(Math.abs(curve),.0015,.005)
    const slide=Math.max(Math.abs(slip),hand&&Math.abs(steer)>.16?.32:0)
    const support=rev||flying||speed<12?0:bend*smooth(slide,.06,.32)
    row[53]=support>.5?.85:Math.max(0,row[53]-dt)
    const outward=Math.sign(curve)*lat
    const exit=outward>0&&input*curve<0?bend*smooth(row[53],0,.4):0
    row[52]=Math.max(support,exit,row[52]-dt*(bend?1.25:3))
    const away=row[56]>0&&input*row[57]<0
    const blend=rev?0:Math.max(row[52]*.9,away?.94:0)
    const traction=front+rear
    const line=trim?steer*.35:steer*.65+input*.35
    const command=away?input*18:line*(8+(line*curve<0?12*smooth(outward,0,4):0))
    const guided=clamp(-demand,-traction*1.17,traction*1.17)+clamp(command-lat*5.2,-traction,traction)
    force=flying?0:Math.min(1,speed/12)*((f+r)*(1-blend)+guided*blend+pull)
  }
  let lateral=clamp(lat+dt*(demand+force),-max,max)
  const excess=Math.max(0,Math.abs(demand)-front-rear)
  const recovery=row[52]||0
  if(!track||!flying)speed=Math.max(0,speed-dt*(.39*excess+Math.min(11,.9*excess)*(1-recovery)+recovery*Math.min(19,1.55*excess)))
  const margin=Math.min(Math.abs(Math.sin(angle))*1.6,(right-left)*.4)
  const next=x+lateral*dt, offset=clamp(next,left+margin,right-margin)
  if(track&&next!==offset){
    const side=Math.sign(next-offset), fresh=side!==row[57]||!row[56]
    row[56]=.24;row[57]=side
    if(fresh){
      row[73]=row[54]=row[55]=kick=direction=0
      slip=oldSlip*.25;lock*=.25
      if(side*steer>0)steer*=.35
    }
    const normal=side*lateral
    if(normal>0){
      const severity=smooth(normal,1.5,12)
      if(fresh){
        speed*=1-.65*severity
        if(normal>5)row[51]=Math.max(row[51],.29+.55*severity)
      }
      lateral=-side*Math.min(speed,2.7,normal*(.035+.185*severity))
      if(side*omega>0)omega*=.35
      if(fresh)omega-=side*severity*.85
      if(side*angle>0)angle=damp(angle,0,18+severity*8)
      const pressure=Math.max(0,side*demand-front-rear)+Math.max(0,side*steer)*(front+rear)*.25*smooth(speed,10,35)
      speed=Math.max(0,speed-dt*(1.3+.06*speed+.1*Math.abs(demand)+4*pressure))
    }
  }else if(next!==offset){speed*=1-.65*smooth(Math.abs(lateral),1.5,12);lateral=clamp(-.1*lateral,-2.7,2.7)}
  const distance=d+sign*Math.sqrt(Math.max(speed**2-lateral**2,.4*speed**2))*dt*(rev?1:pace)/clamp(1+curve*offset,.84,1.16)
  row.set([distance,offset,speed,lateral,angle,omega,steer,slip,transfer,lock,kick,direction,gear,shift,pedal,braking?0:Math.max(0,turbo-(loaded&&!flying?0:dt))])
  if(row.length>=48){
    if(manual)row[36]=Math.max(0,fuel-29*dt)
    const crest=track&&!flying&&speed>52&&row[61]>0&&distance-d>=row[61]
    if(crest)row[62]=1
    if(flying||crest||(lip>=0&&lip<6&&distance-d>lip)){
      row[40]=(flying?vertical:crest?(speed-52)*.14:speed*.16)-gravity*dt
      row[39]=Math.max(0,(flying||crest?height:1.6)+row[40]*dt)
      row[41]=+(row[39]>0)
    }else row[39]=1.6*clamp(1-(lip-distance+d)/20,0,1)**2
    if(track){
      if(row[41]&&!row[62]){
        row[58]=damp(row[58],(braking-gas)*.17,4);row[59]=damp(row[59],steer*.36,4)
      }else if(flying&&!row[41]){
        if(!row[62]){
          if(Math.abs(row[59])<.11&&Math.abs(row[58])<.09&&Math.abs(lateral)<6&&next===offset){
            row[36]=Math.min(100,row[36]+16);row[2]=Math.max(speed,Math.min(top,speed+6));if(row[15]<=.46){row[15]=.46;row[78]=0}
          }else{
            row[60]=Math.min(1,Math.abs(row[58])*4+Math.abs(row[59])*2+Math.abs(lateral)*.03)
            if(Math.abs(row[59])>.24){row[2]*=.92;row[51]=.22}
          }
        }
        row[58]=row[59]=row[62]=0
      }
      if(!row[41])row[62]=0
      row[69]=+(distance>row[63]);row[63]=Math.max(distance,row[63])
      if(row[51]||next!==offset){row[15]=row[76]=row[77]=0;row[72]=1}
      else{
        const beta=Math.abs(angle-Math.atan2(lateral,Math.max(12,row[2])))
        if(!row[41]&&Math.abs(slip)>.24&&row[2]>12){
          row[76]+=dt*row[2]*Math.abs(slip)*(2+6*beta)
          const degrees=Math.round(beta*180/Math.PI)
          if(degrees>=22&&degrees<=39&&gas)row[77]+=dt
        }else if(Math.abs(slip)<.15&&row[76]&&!(kick&&direction)){
          if(row[76]>=36&&row[2]>10&&!row[41]){
            row[78]=+(row[77]>.46&&row[76]>=90)
            row[15]=Math.max(row[15],row[78]?1.12:row[76]>=160?.8:row[76]>=90?.55:.32)
            row[36]=Math.min(100,row[36]+Math.min(32,Math.round(6+Math.round(row[76])/22)))
          }
          row[76]=row[77]=0
        }
        if(Math.abs(curve)>.008&&row[2]>20&&!row[41]){
          row[70]+=dt*row[2]
          if(Math.abs(offset+Math.sign(curve)*4.2)<1.55)row[71]+=dt*row[2]
        }else if(Math.abs(curve)<.005||row[41]){
          if(row[70]>35&&!row[72]){
            const ideal=row[71]>row[70]*.36
            if(ideal&&gas>.65&&Math.abs(slip)<.18){if(row[15]<=.34){row[15]=.34;row[78]=0}}
            row[36]=Math.min(100,row[36]+(ideal?14:7))
          }
          row.fill(0,70,73)
        }
      }
    }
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
    row.fill(0,44,48)
  }
}

export const HANDBRAKE = 1;

export type ReferenceGround = (x: number, z: number) => {
  height: number; friction?: number; rollingResistance?: number;
} | undefined;

/** Separate reference implementation of the vertical spring-damper model. */
export class ReferenceSuspension {
  y = 0.5;
  vy = 0;
  pitch = 0;
  roll = 0;
  pitchRate = 0;
  rollRate = 0;
  longitudinal = 0;
  lateral = 0;
  readonly wheels = new Float64Array(12);

  sample(x: number, z: number, yaw: number, wheelbase: number, rolling: number, dt: number, ground: ReferenceGround) {
    const half = Math.min(4, Math.max(0.25, wheelbase / 2));
    const arms = [[half, .95], [half, -.95], [-half, .95], [-half, -.95]];
    const contacts = arms.map(([a,b]) => ground(x + a*Math.sin(yaw) + b*Math.cos(yaw),
      z + a*Math.cos(yaw) - b*Math.sin(yaw)));
    const steps = Math.ceil(Math.fround(Math.fround(dt) * 120));
    const h = dt / steps;
    const clamp = (x: number, n: number) => Math.min(n, Math.max(-n, x));
    let friction = 0, rollingResistance = 0, split = 0, traction = 0;
    for (let k = 0; k < steps; k++) {
      let pitch = 0, roll = 0, load = 0, bottom = -Infinity;
      friction = rollingResistance = split = 0;
      for (let j = 0; j < 4; j++) {
        const [a,b] = arms[j], c = contacts[j], offset = 3*j;
        this.wheels.set([-.2, 0, 0], offset);
        if (!c) continue;
        const floor = c.height - a*this.pitch - b*this.roll;
        bottom = Math.max(bottom, floor + .28);
        const travel = floor + .5 - this.y;
        if (travel < -.2) continue;
        const rate = this.vy + a*this.pitchRate + b*this.rollRate;
        const force = Math.max(0, Math.min(4*9.81, 9.81/4 + 48*travel - 4.5*rate));
        const weight = force/9.81, grip = c.friction ?? 1;
        this.wheels.set([Math.min(.22, travel), weight, grip], offset);
        pitch += a*force;
        roll += b*force;
        load += weight;
        friction += weight*grip;
        rollingResistance += weight*(c.rollingResistance ?? rolling/9.81);
        split += Math.sign(b)*grip/2;
      }
      traction = Math.min(1, friction);
      friction /= Math.max(1, load);
      rollingResistance /= Math.max(1, load);
      const lever = .52*Math.min(1, load);
      this.vy = clamp(this.vy + (load-1)*9.81*h, 40);
      this.y += this.vy*h;
      if (this.y < bottom) { this.y = bottom; this.vy = Math.max(0, this.vy); }
      this.pitchRate = clamp(this.pitchRate + ((pitch+this.longitudinal*lever)/1.8-1.5*this.pitchRate)*h, 3);
      this.rollRate = clamp(this.rollRate + ((roll+this.lateral*lever)/.95-1.5*this.rollRate)*h, 3);
      this.pitch = clamp(this.pitch + this.pitchRate*h, .45);
      this.roll = clamp(this.roll + this.rollRate*h, .45);
    }
    return { friction, rollingResistance, split, traction };
  }
}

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
  step(inX: number, inY: number, actions: number, dt: number, surface?:{friction?:number;rollingResistance?:number},
    suspension?: { cars: ReferenceSuspension[]; ground: ReferenceGround }): void {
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
      const chassis = suspension?.cars[i];
      const wheels = chassis?.sample(this.x[i], this.z[i], yaw, wheelbase, rolling, dt, suspension!.ground);
      const contact = wheels ?? surface;

      // 1. steering
      const speedBefore = vx * Math.sin(yaw) + vz * Math.cos(yaw);
      const limit = maxSteer / (1 + Math.abs(speedBefore) / steerFalloff);
      const maxDelta = steerRate * dt;
      const steer = this.steer[i] + Math.min(maxDelta, Math.max(-maxDelta, steerInput * limit - this.steer[i]));

      // 2. yaw
      let yawRate = (-speedBefore * Math.tan(steer)) / wheelbase;
      if (handbrake) yawRate *= 1 + yawBoost;
      if (wheels) yawRate = (yawRate - wheels.split*inY*.35)*wheels.traction;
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
      const traction = Math.min(1, contact?.friction ?? 1);
      accel *= traction;
      braking *= traction;
      braking += contact?.rollingResistance===undefined?rolling:9.81*contact.rollingResistance;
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
      grip *= contact?.friction??1;
      vs *= Math.exp(-grip * dt);

      vx = fx * vf + sx * vs;
      vz = fz * vf + sz * vs;
      if (chassis) {
        const ax = (vx-this.vx[i])/dt, az = (vz-this.vz[i])/dt;
        chassis.longitudinal = Math.min(15, Math.max(-15, ax*fx + az*fz));
        chassis.lateral = Math.min(15, Math.max(-15, ax*sx + az*sz));
      }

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
