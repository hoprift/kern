import type { EngineRuntime } from './engine-bridge.ts';
import { buildReplayScene, decodeMeta } from './replay.ts';
import { testTrack, WHEEL_SETUP } from './track.ts';
import type { CameraCollide, CameraSubject, Pose, V3 } from './camera/types.ts';
import { clamp, dist3 } from './camera/math.ts';
import { highlightCollector, type Highlight } from './replay-highlights.ts';

export interface Shot {
  tick: number;
  kind: 'chase' | 'hood' | 'track' | 'drift' | 'jump';
  station?: V3;
  side?: number;
}
export interface Sample {
  position: V3;
  yaw: number;
  drift: boolean;
  air: boolean;
  speed: number;
}

export function shotAt(shots: readonly Shot[], tick: number) {
  let lo=0, hi=shots.length;
  while (lo<hi) {
    const mid = (lo+hi)>>>1;
    if (shots[mid].tick<=tick) lo=mid+1;
    else hi=mid;
  }
  return shots[lo-1];
}

// Score a stationary viewpoint for the entire shot, including its exit.
export function planShot(tick:number, samples:Sample[], stations:V3[], clear:(a:V3,b:V3)=>boolean,
  previous?:Shot): Shot {
  const jump = samples.find(s=>s.air);
  const drift = samples.find(s=>s.drift && s.speed>4);
  const action = jump ?? drift;
  const focus = action ?? samples[Math.floor(samples.length/2)];
  const kind = jump ? 'jump' : drift ? 'drift' : 'track';
  if (!action && previous?.kind === 'track' && focus.speed>4) return {tick,kind:'hood'};
  if (!action && previous && previous.kind!=='chase') return {tick,kind:'chase'};
  let best = Infinity, station:V3 | undefined;
  for (const point of stations) {
    const dx = point[0]-focus.position[0], dz = point[2]-focus.position[2];
    const side = Math.abs(dx*Math.cos(focus.yaw)-dz*Math.sin(focus.yaw));
    const score = Math.abs(dist3(point,focus.position)-(action?13:18)) + (action ? Math.max(0,10-side)*2 : 0);
    if (score>=best || point===previous?.station) continue;
    if (!samples.every(s=>{
      const d = dist3(point,s.position);
      return d>=5 && d<=55 && clear(s.position,point);
    })) continue;
    best=score;
    station=point;
  }
  if (station) return {tick,kind,station};
  if (action) return {tick,kind,side:previous?.side===1 ? -1 : 1};
  return {tick,kind:previous?.kind==='chase' && focus.speed>4 ? 'hood' : 'chase'};
}

/** Run a private replay in bounded chunks. No writes to the live engine or replay. */
export async function planReplay(runtime:EngineRuntime, bytes:Uint8Array, signal:AbortSignal,
  yieldFrame:()=>Promise<void>, onShot?:(shot:Shot)=>void,
  onHighlights?:(events:Highlight[],length:number,rate:number)=>void): Promise<Shot[]> {
  const meta = decodeMeta(runtime,bytes);
  if (meta.scene!=='racing' || meta.players) throw Error('Einzelrennen erforderlich');
  const track = testTrack(meta.wheelCourse);
  const stations:V3[] = [];
  for (let i=0;i<track.centerLine.length-1;i+=4) {
    const [x,z] = track.centerLine[i];
    stations.push([x*1.22, i%8 ? 4 : 7, z*1.32]);
  }
  if (meta.wheelCourse==='ramp') stations.unshift([73,3.8,25],[44,6,36]);
  const {engine,vehicleId} = buildReplayScene(runtime,meta);
  const raw = engine.raw;
  const clear = (from:V3,to:V3) => {
    const d = dist3(from,to);
    return !raw.raycast(...from,(to[0]-from[0])/d,(to[1]-from[1])/d,(to[2]-from[2])/d,d).length;
  };
  try {
    const error = raw.start_playback(bytes);
    if (error) throw Error(error);
    const length = raw.playback_status()[3];
    const highlights = highlightCollector(meta.tickRate,length);
    const stride = Math.max(1,Math.round(meta.tickRate/10));
    const duration = Math.round(meta.tickRate*3);
    const shots:Shot[] = [];
    let cursor = 0, budget = 0;
    for (let start=0;start<length;start+=duration) {
      // Merge a short tail into the last shot.
      const end = length-start < duration+meta.tickRate*1.5 ? length : start+duration;
      const samples:Sample[] = [];
      for (let t=start;;t=Math.min(end,t+stride)) {
        signal.throwIfAborted();
        while (cursor<t) {
          const next = raw.advance_playback(t);
          if (next<=cursor) throw Error('Wiedergabe unterbrochen');
          cursor=next;
        }
        if (!raw.vehicle_telemetry(vehicleId)) throw Error('Fahrzeug fehlt');
        const p = raw.entity_info(vehicleId);
        const v = new Float32Array(runtime.memory.buffer,raw.telemetry_ptr(),9);
        const wheels = new Float32Array(runtime.memory.buffer,raw.wheels_ptr(),18);
        const air = meta.setup===WHEEL_SETUP && t>0 && wheels[7]+wheels[10]+wheels[13]+wheels[16]===0;
        samples.push({position:[p[0],p[1]+.45,p[2]],yaw:v[4],drift:!!v[6],speed:v[0],air});
        if (t!==start || t===0) highlights.sample(t,air,!!v[6] && v[0]>4);
        if (++budget===90) { budget=0; await yieldFrame(); signal.throwIfAborted(); }
        if (t===end) break;
      }
      const shot = planShot(start,samples,stations,clear,shots.at(-1));
      shots.push(shot);
      onShot?.(shot);
      if (end===length) break;
    }
    if (raw.playback_status()[5]) throw Error('Abweichende Wiedergabe');
    onHighlights?.(highlights.events,length,meta.tickRate);
    return shots;
  } finally { engine.dispose(); }
}

// No history-dependent smoothing: a seek resolves the same shot immediately.
export function directorPose(shot:Shot, car:CameraSubject, collide?:CameraCollide): Pose {
  const [x,y,z] = car.position, sx = Math.sin(car.yaw), sz = Math.cos(car.yaw);
  const pivot:V3 = [x,y+.45,z];
  const pose:Pose = {position:[x,y,z],look:pivot,fov:55,roll:0};
  if (shot.station && (!collide || collide(pivot,shot.station,.1)>=.999)) {
    pose.position = [...shot.station];
    pose.fov = clamp(2*Math.atan(4.5/dist3(pivot,pose.position))*180/Math.PI,17,68);
    return pose;
  }
  if (shot.kind==='hood') {
    pose.position = [x+sx*1.05,y+1.23,z+sz*1.05];
    pose.look = [x+sx*15,y+.54,z+sz*15];
    pose.fov = 72;
    return pose;
  }
  const action = shot.kind==='jump' || shot.kind==='drift';
  const back = action ? 4 : 9, side = action ? (shot.side ?? 1)*7 : 0;
  const pos:V3 = [x-sx*back+sz*side,y+(action?2.3:3.7),z-sz*back-sx*side];
  const free = collide ? clamp(collide(pivot,pos,.3),0,1) : 1;
  for(let i=0;i<3;i++) pose.position[i]=pivot[i]+(pos[i]-pivot[i])*free;
  pose.look = [x+sx*2,y+.65,z+sz*2];
  return pose;
}
