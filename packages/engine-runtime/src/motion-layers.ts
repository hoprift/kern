import { solveTwoBone } from './animation/rig.ts'
import { playbackClock } from './network60.ts'
import { snapshotWindow, interpolatePose } from './client.ts'

type V3=[number,number,number]
type Quaternion=[number,number,number,number]
type Joint={position:V3,rotation:Quaternion}
type Pose=Record<string,Joint>
interface MotionLayer { pose:Pose,weight:number,mask?:Record<string,number>,additive?:boolean }

function smooth(value:number,a:number,b:number){
    const t=Math.max(0,Math.min(1,(value-a)/(b-a)))
    return t*t*(3-2*t)
}
function normalize(q:Quaternion):Quaternion{
    const length=Math.hypot(...q)
    if(!Number.isFinite(length)||length===0)throw Error('Invalid orientation')
    return q.map(v=>v/length) as Quaternion
}
function rotate([x,y,z,w]:Quaternion,[a,b,c,d]:Quaternion):Quaternion{
    return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
}
function mix(from:Quaternion,to:Quaternion,t:number){
    const a=normalize(from),b=normalize(to)
    const dot=a.reduce((sum,n,i)=>sum+n*b[i],0)
    const angle=Math.acos(Math.min(1,Math.abs(dot)))
    const f=angle<1e-5?1-t:Math.sin(angle*(1-t))/Math.sin(angle)
    const g=angle<1e-5?t:Math.sin(angle*t)/Math.sin(angle)
    return normalize(a.map((n,i)=>f*n+(dot<0?-g:g)*b[i]) as Quaternion)
}

// Local space layers in priority order. Additive poses store deltas from rest.
export function blendMotionLayers(base:Pose,layers:readonly MotionLayer[]):Pose{
    const result:Pose=structuredClone(base)
    for(const {pose,weight,mask,additive} of layers){
        for(const [id,target] of Object.entries(pose)){
            if(!Object.hasOwn(result,id))continue
            const t=Math.min(1,Math.max(0,weight*(mask?(Object.hasOwn(mask,id)?mask[id]:0):1)))
            if(!Number.isFinite(t))throw Error('Invalid weight')
            if(!t)continue
            const joint=result[id]
            joint.rotation=mix(joint.rotation,additive?rotate(joint.rotation,target.rotation):target.rotation,t)
            joint.position=joint.position.map((x,i)=>x+t*(target.position[i]-(additive?0:x))) as V3
        }
    }
    return result
}
function checkTime(t:number){if(!Number.isFinite(t)||t<0)throw Error('Invalid motion time')}

export function createMotionMixer(initial:Pose){
    let current=structuredClone(initial),from=current,elapsed=0,duration=0
    return {
        transition(seconds:number){
            checkTime(seconds)
            from=current
            duration=seconds
            elapsed=0
        },
        sample(dt:number,pose:Pose,layers:readonly MotionLayer[]=[]){
            checkTime(dt)
            elapsed+=dt
            const weight=duration?smooth(elapsed,0,duration):1
            current=blendMotionLayers(from,[{pose,weight}])
            return blendMotionLayers(current,layers)
        }
    }
}

// Solve against the blended world-space endpoint. Keep both bone lengths fixed.
export function solveLimbIK(root:V3,mid:V3,end:V3,target:V3,pole:V3,weight=1){
    const distance=(a:V3,b:V3)=>Math.hypot(...a.map((v,i)=>v-b[i]))
    const a=distance(root,mid),b=distance(mid,end)
    if(![root,mid,end,target,pole].every(p=>p.length===3&&p.every(Number.isFinite))||
        !Number.isFinite(weight)||weight<0||weight>1||Math.min(a,b)<1e-5)throw Error('Invalid limb')
    if(!weight)return {mid:[...mid] as V3,end:[...end] as V3,reached:distance(end,target)<1e-4}
    const blend=(v:V3,w:V3)=>v.map((n,i)=>n+(w[i]-n)*weight) as V3
    return solveTwoBone(root,a,b,blend(end,target),blend(mid,pole))
}

export function chargePosture(wait:number,charging:boolean,now:number) {
    if(wait>0){
        const ready=smooth(.72-wait,0,.25),scrape=Math.sin(now*24)
        return {pitch:-.21*ready,roll:.033*scrape,forward:.13*ready,hoof:-.3+.68*scrape,lift:0}
    }
    return {pitch:charging?-.19:0,roll:0,forward:0,lift:charging?.04*Math.abs(Math.sin(now*17)):0}
}
type Fall={x:number,y:number,z:number,side:number,yaw:number,minY:number,maxY:number,radius:number,floor:number}
export function collapseMotion({x,y,z,side,yaw,minY,maxY,radius,floor}:Fall){
    const slide=.57*radius*side
    const dx=-Math.cos(yaw)*slide,dz=Math.sin(yaw)*slide
    const drop=Math.max(0,y-floor)
    const impact=Math.max(.43,Math.sqrt(drop/6.2))
    const landing=impact-.43
    return (age:number)=>{
        const roll=smooth(age,0,.43)
        const contact=Math.max(0,age-impact)
        const settle=Math.sin(23*contact)*Math.exp(-9*contact)
        const tilt=(Math.PI*.5*roll+.24*settle)*side
        const bounce=.12*Math.abs(settle)
        const height=drop>.12?Math.max(floor,y-6.2*age*age):y*(1-roll)+floor*roll
        const bottom=Math.cos(tilt)*(Math.abs(tilt)>Math.PI*.5?maxY:minY)
        return {x:x+dx*roll,y:height-bottom+radius*Math.abs(Math.sin(tilt))+bounce,z:z+dz*roll,
            tilt,alpha:1-smooth(age,1.65+landing,2.25+landing)}
    }
}

interface WeaponMotion {time?:number,fire?:number,ammo?:number,reload?:number,reloadEmpty?:boolean,rightShot?:boolean,draw?:number,mantle?:number}
interface BoltPose {actionZ?:number,otherZ?:number,hammerZ?:number,bolt?:number,handleZ?:number}
export function createBoltMotion(id:number,close:number,firstPerson:boolean){
    const slide=id===0||id===8||id===9
    const holdOpen=slide||id===2||id===6||id===7
    let shot=-Infinity,previous=0
    return ({time=0,fire=0,ammo,reload=0,reloadEmpty=ammo===0,rightShot=true,draw=1,mantle=0}:WeaponMotion={},actionZ=0):BoltPose=>{
        if(id===5||id===12)return {}
        if(id===11)return {hammerZ:-.58-.52*smooth(fire,.28,.95)}
        if(fire===1||fire>previous+.1)shot=time-(1-fire)*.15
        previous=fire
        if(reload||draw<1||mantle||time<shot)shot=-Infinity
        const age=time-shot
        const closeMotion=1-smooth(reload,close-.049,close)
        const release=reload?(reloadEmpty?closeMotion:0):Number(ammo===0)
        if(slide){
            const recoil=reload?0:smooth(fire,.24,.89)
            const lastRight=id===8&&ammo===1&&(!reload||reload<close)
            return {actionZ:(id===0?5.3:4.5)*(lastRight?1:release||((id!==8||rightShot)?recoil:0)),
                otherZ:id===8?4.5*(release||(!rightShot?recoil:0)):undefined}
        }
        let cycle
        const result:BoltPose={}
        if(id===3){
            cycle=smooth(age,.14,.32)*(1-smooth(age,.39,.56))
        }else if(id===4){
            cycle=firstPerson?actionZ/9:smooth(age,.14,.29)*(1-smooth(age,.33,.46))
            if(!firstPerson)result.actionZ=9*cycle
        }else{
            const threshold=(id===6||id===10)?.65:(id===1||id===2)?.44:.2
            cycle=smooth(fire,threshold,.96)
        }
        if(reload)cycle=reloadEmpty?closeMotion*(holdOpen?1:smooth(reload,close-.14,close-.065)):0
        else if(holdOpen&&ammo===0)cycle=1
        result.bolt=cycle
        if(id===3)result.handleZ=-.76*(reload?cycle:smooth(age,.07,.15)*(1-smooth(age,.55,.64)))||0
        return result
    }
}

type RacePose={stamp:number,pose:ArrayLike<number>}
type RaceBuffer={samples?:RacePose[],playback?:ReturnType<typeof playbackClock>}
interface RaceMotion extends RaceBuffer {
 gone?:boolean,interpolated?:Float64Array,d:number,x:number,yaw:number,lift:number,
 speed:number,tilt:number,steer:number,bodyRoll:number,air:boolean,airRoll:number,boost:boolean,time:number
}
// Both clients count milliseconds from the ping-adjusted green light.
// Old servers omit the timestamp. Bound clock skew and never trust a peer
// to schedule poses far into the future or affect authoritative race time.
export function queueRacePose(car:RaceBuffer,pose:ArrayLike<number>,at:number,received:number){
 const samples=car.samples??=[]
 const stamp=Number.isFinite(at)&&Math.abs(received-at)<500?Math.min(at,received):received
 const clock=car.playback??=playbackClock(50)
 if(samples.length&&stamp<=samples.at(-1)!.stamp)return
 if(samples.length&&stamp-samples.at(-1)!.stamp>300)samples.length=0
 if(!samples.length)clock.reset()
 clock.observe(stamp,received)
 const item=samples.length===6?samples.shift()!:{pose,stamp}
 item.pose=pose
 item.stamp=stamp
 samples.push(item)
}

export function moveRemoteRace(car:RaceMotion,now:number,dt:number,goal:number,time:number){
 const samples=car.samples
 if(!samples?.length||car.gone)return
 // Adaptive playback absorbs bursts. Beyond the latest
 // sample predict longitudinal travel only, stopping after a short outage.
 const playback=car.playback?.sample(now)??now-50
 const {a,b,fraction,age:elapsed}=snapshotWindow(samples,playback)
 const value=car.interpolated??=new Float64Array(10)
 interpolatePose(value,a.pose,b?.pose,fraction)
 const age=Math.min(.13,elapsed)
 // Keep a full network frame for interpolation. Ease out the additional
 // smoothing lag only on steady playback, never during a prolonged outage.
 const stable=Math.max(0,Math.min(1,1-(now-playback-50)/20))
 const k=1-Math.exp(-dt*(38+18*stable*Math.max(0,1-age/.05)))
 car.speed=value[2]
 car.d+=(Math.min(goal,value[0]+car.speed*age)-car.d)*k
 car.x+=(value[1]-car.x)*k
 car.yaw+=(value[3]-car.yaw)*k
 car.lift+=(value[4]-car.lift)*k
 car.tilt=value[5]
 car.steer=value[6]
 car.bodyRoll=value[7]
 car.air=car.lift>.1
 car.airRoll=value[8]
 car.boost=value[9]>=.5
 car.time=time
}

type ViewerId=string|number
type ViewerState={you:ViewerId,phase:string,mode:string,players:{id:ViewerId,hp:number,connected?:boolean,team?:ViewerId,name?:string}[]}
type ReplayPose={yaw:number,fire?:number}&Partial<Record<typeof fields[number],number>>
type ReplayEntry=ReplayPose & {at:number}
type Viewer={mode:'killcam',id:ViewerId,name?:string,progress:number}|{mode:'spectator',id:ViewerId,name?:string,next:ViewerId}
// A bounded, round-local timeline. All timestamps use the receiving client's clock.
const windowMs=3000
const fields=['x','y','z','pitch','aim','speed','vertical','strafe','forward','crouch','land'] as const
function interpolate(track:ReplayEntry[],at:number){
  let lo=0,hi=track.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(track[mid].at<=at)lo=mid+1
    else hi=mid
  }
  const a=track[Math.max(0,lo-1)],b=track[lo]
  const out={...a}
  if(!b||a===b||b.at-a.at>400)return out
  const t=(at-a.at)/(b.at-a.at)
  for(const key of fields)out[key]=(a[key]??0)*(1-t)+(b[key]??0)*t
  const dy=b.yaw-a.yaw
  out.yaw+=Math.atan2(Math.sin(dy),Math.cos(dy))*t
  return out
}

export function createShooterReplay(){
  const tracks=new Map<ViewerId,ReplayEntry[]>(),deaths=new Map<ViewerId,number>()
  let clip:{by:ViewerId,at:number,start:number,duration:number,begin?:number}|null=null
  let selected:ViewerId|null=null,watching:Viewer|null=null,skipped=false
  function reset(){
    tracks.clear()
    deaths.clear()
    clip=selected=watching=null
    skipped=false
  }
  function record(id:ViewerId,pose:ReplayPose,at:number){
    if(clip||deaths.has(id))return
    if(!tracks.has(id))tracks.set(id,[])
    const track=tracks.get(id)!
    if(at-(track.at(-1)?.at??-Infinity)<24&&pose.fire!==1)return
    track.push({...pose,at})
    while(track.length>200||(track.length>1&&track[1].at<at-windowMs))track.shift()
  }
  function killed({by,target}:{by:ViewerId,target:ViewerId},state:ViewerState,at:number){
    if(clip)return
    deaths.set(target,at)
    if(target!==state.you||!tracks.has(by)||!tracks.has(target))return
    const start=Math.max(at-windowMs,tracks.get(by)![0].at,tracks.get(target)![0].at)
    clip={by,at,start,duration:(at-start)*.925}
    selected=by
  }
  function nextViewer(){
    if(!watching)return
    if(watching.mode==='killcam')skipped=true
    else selected=watching.next
  }
  function update(state:ViewerState,at:number){
    watching=null
    const me=state.players.find(p=>p.id===state.you)
    if(!me||me.hp>0)return null
    const live=state.phase==='live'
    const teams=state.mode==='2v2'
    if(clip&&!skipped&&!(teams&&live)){
      clip.begin??=at
      const elapsed=at-clip.begin
      if(elapsed<=clip.duration+200){
        const progress=Math.min(1,elapsed/Math.max(1,clip.duration))
        const instant=clip.start+(clip.at-clip.start)*progress
        const poses=new Map<ViewerId,ReplayEntry>()
        for(const [id,track] of tracks){
          if(id!==me.id&&(deaths.get(id)??Infinity)<=instant)continue
          poses.set(id,interpolate(track,instant))
        }
        const player=state.players.find(p=>p.id===clip!.by)
        watching={mode:'killcam',id:clip.by,name:player?.name,progress}
        return {...watching,poses,pose:poses.get(clip.by),instant}
      }
    }
    if(!live)return null
    const candidates=state.players.filter(p=>p.hp>0&&p.connected!==false&&p.id!==me.id&&(!teams||p.team===me.team))
    if(!candidates.length)return null
    const i=Math.max(0,candidates.findIndex(p=>p.id===selected))
    const player=candidates[i]
    selected=player.id
    watching={mode:'spectator',id:selected,name:player.name,next:candidates[(i+1)%candidates.length].id}
    return watching
  }
  reset()
  return {record,killed,reset,nextViewer,update,get watching(){return watching}}
}
