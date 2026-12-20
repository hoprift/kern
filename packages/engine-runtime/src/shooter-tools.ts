import {acknowledgedInputs} from './prediction.ts'
import {correctionWeight} from './network60.ts'

interface WeaponSpec {
  slot:number, max:number, melee?:boolean, draw:number, reload:number,
  head:number, body:number, falloffStart:number, falloffEnd:number,
  minFactor:number, hip:number, focused:number, kick:number
}
type PacketWriter = {toArray(target:Float64Array,offset?:number):unknown}
type Stock = {index:number, ammo:number, remaining:number}
type Trigger = {interval:number, burst?:number, burstDelay?:number}
type WeaponEvent = 'switch'|'reload'|'shot'|'slash'

export function createShooterTools<T extends WeaponSpec>(
  shooter_weapon:(op:number,packet:Float64Array)=>unknown, catalog:readonly T[]
) {
  const knife=catalog.findIndex(item=>item.melee)
  const choices=[1,2].map(slot=>catalog.flatMap((item,i)=>item.slot===slot?[i]:[]))

  // Operation numbers and packet layouts are defined in engine-core/shooter_weapon.rs.
  function apply(op:number,packet:Float64Array){
    if(!shooter_weapon(op,packet))throw new RangeError('Ungültige Waffendaten')
    return packet[0]
  }

  const damage=new Float64Array(5)
  function damageAt(index:number,distance:number,head=false){
    const item=catalog[index]
    damage.set([head?item.head:item.body,distance,item.falloffStart,item.falloffEnd,item.minFactor])
    return apply(0,damage)
  }

  function createRecoil(){
    const p=new Float64Array(8)
    p[0]=1
    return {
      get x(){return p[4]},get y(){return p[5]},
      push(index:number,aim:number){
        p[6]=catalog[index].kick
        p[7]=aim
        apply(1,p)
      },
      update(dt:number){p[6]=dt;apply(2,p)},
      reset(){p.fill(0);p[0]=1}
    }
  }

  // The server applies the same factor using its own remaining stock.
  const reloadDuration=(index:number,ammo:number)=>catalog[index].reload*(ammo>0?.8:1)
  const events:WeaponEvent[]=['switch','reload','shot','slash']
  function createLoadout(event:(name:WeaponEvent,index:number)=>void=()=>{}){
    const p=new Float64Array(9+catalog.length*5)
    p.set([0,choices[0][0],choices[1][0],knife])
    catalog.forEach((item,i)=>p.set([item.slot,item.max,item.draw,item.reload],9+5*i))
    apply(5,p)
    const modelAt=(i:number)=>Number.isInteger(i)&&i>=0&&i<3?p[1+i]:undefined
    const active=()=>p[1+p[0]]
    const ammoAt=(i:number)=>p[13+5*(modelAt(i)??NaN)]
    function command(op:number){
      if(!shooter_weapon(op,p))return false
      const code=p[8]
      if(code===2)p[12+5*active()]=reloadDuration(active(),ammoAt(p[0]))
      if(code)event(events[code-1],active())
      // An empty trigger can request a reload without firing.
      return op!==9||code!==2
    }
    return {
      get index(){return active()},
      get slot(){return p[0]},
      get ammo(){return ammoAt(p[0])},
      get max(){return catalog[active()].max},
      get draw(){return p[4]},
      get reload(){return p[5]},
      get reloadEmpty(){return p[5]>0&&ammoAt(p[0])===0},
      get reloadSeconds(){return reloadDuration(active(),ammoAt(p[0]))},
      modelAt,ammoAt,
      syncStock({index,ammo,remaining}:Stock){
        if(index!==active()||!Number.isInteger(ammo)||ammo<0||ammo>catalog[index].max||
           !Number.isFinite(remaining)||remaining<0||(remaining>0&&ammo===catalog[index].max)||remaining>reloadDuration(index,ammo)+1e-9)return false
        p[13+5*index]=ammo
        const seconds=reloadDuration(index,ammo)
        p[12+5*index]=seconds
        p[5]=remaining?Math.max(Number.EPSILON,1-remaining/seconds):0
        return true
      },
      restart(){apply(5,p)},
      equip(pair:readonly number[]){
        if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||!Number.isInteger(pair[1]))return false
        p.set(pair,6)
        const ok=command(6)
        p[6]=p[7]=0
        return ok
      },
      switchTo(i:number){
        if(!Number.isInteger(i)||i<0||i>2)return false
        p[6]=i
        return command(7)
      },
      refill(){return command(8)},
      shoot(){return command(9)},
      update(dt:number){p[6]=dt;apply(10,p)}
    }
  }

  const spread=new Float64Array(7)
  function spreadAngle({aim=0,grounded=true,speed=0,sneak=false,index=0}){
    const item=catalog[index]
    spread[0]=item.hip
    spread[1]=item.focused
    spread[2]=aim
    spread[3]=speed
    spread[4]=grounded?1:0
    spread[5]=sneak?1:0
    spread[6]=item.melee?1:0
    return apply(3,spread)
  }

  const sample=new Float64Array(6)
  function scatter<D extends PacketWriter & {fromArray(data:Float64Array):D}>(direction:D,angle:number,random:()=>number){
    const azimuth=random(),depth=random()
    direction.toArray(sample)
    sample[3]=angle
    sample[4]=azimuth
    sample[5]=depth
    apply(4,sample)
    return direction.fromArray(sample)
  }

  const rays=new Float64Array(40)
  function nearMiss(paths:readonly number[],eye:PacketWriter,rotation:PacketWriter){
    if(!Array.isArray(paths)||paths.length<6||paths.length>33||paths.length%3||!paths.every(Number.isFinite))return
    eye.toArray(rays)
    rotation.toArray(rays,3)
    rays.set(paths,7)
    if(shooter_weapon(11,rays.subarray(0,paths.length+7))&&rays[1]>0)return {angle:rays[0],strength:rays[1]}
  }

  // One trigger starts a volley. Only a successful shot queues its successor.
  function createBurst(){
    let remaining=0
    return {
      get pending(){return remaining>0},
      cancel(){remaining=0},
      fired(item:Trigger,ammo:number){
        if(!item.burst)return item.interval
        remaining=(remaining||item.burst)-1
        if(!ammo)remaining=0
        return remaining?item.interval:item.burstDelay
      }
    }
  }
  return {catalog,knife,choices,damageAt,createRecoil,createLoadout,spreadAngle,scatter,nearMiss,createBurst}
}

type Motion = number[]
type XYZ = {x:number,y:number,z:number}
interface PredictedPlayer<K,E> {
  position:XYZ & {toArray():number[]}
  restore(motion:Motion):unknown
  step(input:Motion,event?:E,knife?:boolean):unknown
  update(dt:number,keys:K,yaw:number,event:E,aim:number):Motion
}
type Pending = {seq:number,inputs:Motion[],knife:boolean}

// Input batches and their acknowledgments use the same sequence within a round.
// Replaying movement must not replay sounds or other one-shot effects.
export function createShooterPrediction<K,E>(knife:number){
  const outstanding=acknowledgedInputs<Pending>(16)
  const drift=[0,0,0]
  function smooth(position:XYZ,dt:number){
    const decay=correctionWeight(dt,Math.hypot(...drift),.18)
    position.x+=drift[0]*=decay
    position.y+=drift[1]*=decay
    position.z+=drift[2]*=decay
  }
  let player:PredictedPlayer<K,E>|undefined,seq=0,batch:Motion[]=[],elapsed=0
  let snapshot:Motion|undefined,lastKeys:Motion|undefined,edge=false
  function reset(){
    player=snapshot=undefined
    seq=0
    lastKeys=undefined
    drift.fill(0)
    outstanding.reset()
    discard()
  }
  function discard(){
    edge=false
    batch=[]
    elapsed=0
  }
  function suspend(){
    snapshot=undefined
    drift.fill(0)
    outstanding.reset()
    discard()
    lastKeys=undefined
  }
  function predict(next:PredictedPlayer<K,E>,dt:number,keys:K,yaw:number,event:E,aim:number){
    player=next
    if(snapshot){
      player.restore(snapshot)
      snapshot=undefined
    }
    if(dt<=0||batch.length>=24||elapsed+dt>.35||outstanding.full)return
    const step=player.update(dt,keys,yaw,event,aim)
    // Keep an edge pending across backpressure until the batch is accepted.
    if(lastKeys)for(let i=3;i<9;i++)if(step[i]!==lastKeys[i])edge=true
    lastKeys=step
    batch.push(step)
    elapsed+=dt
  }
  function send<T extends {index:number}>(pose:T,transmit:(packet:T & {seq:number,inputs:Motion[]})=>boolean){
    if(outstanding.full||!transmit({...pose,seq:seq+1,inputs:batch}))return false
    // The wire protocol carries a single equipped weapon per input batch.
    outstanding.push({seq:++seq,inputs:batch,knife:pose.index===knife})
    discard()
    return true
  }
  function reconcile({seq:id,motion}:{seq:number,motion:Motion}){
    if(!Array.isArray(motion)||motion.length<34||!motion.every(Number.isFinite)||
       !outstanding.acknowledge(id,seq))return false
    if(!player){snapshot=motion;return true}
    const current=player
    const before=current.position.toArray()
    player.restore(motion)
    outstanding.replay(entry=>{for(const input of entry.inputs)current.step(input,undefined,entry.knife)})
    for(const input of batch)player.step(input)
    // Only the rendered view eases small corrections. Never interpolate a respawn.
    drift[0]+=before[0]-player.position.x
    drift[1]+=before[1]-player.position.y
    drift[2]+=before[2]-player.position.z
    if(Math.hypot(...drift)>.18)drift.fill(0)
    return true
  }
  return {reset,suspend,predict,send,reconcile,smooth,get sent(){return seq},
    get due(){return (edge&&elapsed>=.016)||batch.length>=20||elapsed>=.24}}
}
