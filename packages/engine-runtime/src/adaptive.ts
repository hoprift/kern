export function adaptiveBufferScale(scale:number,base:number) {
    return base<1?base*scale:Math.max(.9,scale)
}
export function adaptiveResolutionState(){
    let scale=1
    return {
        get scale(){return scale},
        update(next:number,base:number){
            if(!Number.isFinite(next)||Math.abs(next-scale)<=.01)return false
            const changed=adaptiveBufferScale(scale,base)!==adaptiveBufferScale(next,base)
            scale=next
            return changed
        }
    }
}

export function sceneryTiers<T>(items:Iterable<T>,size:(item:T)=>number):[T[],T[],T[]] {
    const tiers:[T[],T[],T[]]=[[],[],[]]
    for(const item of items){
        const s=size(item)
        tiers[s<1.2?2:s<3?1:0].push(item)
    }
    return tiers
}

// Hit geometry is independent of frame pressure.
export function adaptiveGeometry<T>(d2:number,detail:number,current:T,near:T,far:T,renderNear?:boolean,enter=12,exit=14) {
    const geometry=d2<enter**2?near:d2>exit**2?far:current
    if(detail===1)renderNear=geometry===near
    else if(d2<(enter*detail)**2)renderNear=true
    else if(d2>(exit*detail)**2)renderNear=false
    return {geometry,renderNear}
}

function stagger(tick:number,id:string,period:number) {
    if(period===1)return true
    let hash=0
    for(let i=0;i<id.length;i++)hash=(Math.imul(hash,31)+id.charCodeAt(i))>>>0
    return (tick%period+hash)%period===0
}
export function adaptiveAnimation(tick:number,id:string,distance:number,near=25,far=60) {
    return stagger(tick,id,distance<=near?1:distance<=far?2:4)
}

export interface AdaptiveActor {
    id:string
    distance:number
    critical?:boolean
    /** Allow resting cosmetic bodies only. Never suspend gameplay bodies. */
    cosmetic?:boolean
    restingTicks?:number
}

export function createAdaptiveScheduler({near=25,far=60,visible=150,shadows=8,sleepTicks=120}={}) {
    if(![near,far,visible].every(Number.isFinite)||near<0||far<near||visible<far||
        ![shadows,sleepTicks].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('INVALID_BUDGET')
    function plan(tick:number,actors:readonly AdaptiveActor[],scale=1) {
        if(!Number.isSafeInteger(tick)||tick<0||!Number.isFinite(scale)||scale<=0||scale>1)throw Error('INVALID_FRAME')
        const ids=new Set<string>()
        const eligible:AdaptiveActor[]=[]
        for(const actor of actors) {
            if(!actor.id||ids.has(actor.id)||!Number.isFinite(actor.distance)||actor.distance<0)throw Error('INVALID_ACTOR')
            ids.add(actor.id)
            if(actor.distance<=far*scale)eligible.push(actor)
        }
        eligible.sort((a,b)=>Number(!!b.critical)-Number(!!a.critical)||a.distance-b.distance||(a.id<b.id?-1:1))
        const casting=new Set(eligible.slice(0,Math.floor(shadows*scale)))
        return actors.map(actor=>{
            const {id,distance,critical=false}=actor
            const tier=critical||distance<=near?0:distance<=far?1:distance<=visible?2:3
            // Client pressure may never affect the simulation's decision schedule.
            const think=stagger(tick,id,[1,3,12,30][tier])
            const animate=critical||(distance<=visible*scale&&adaptiveAnimation(tick,id,distance,near*scale,far*scale))
            const sleep=!!actor.cosmetic&&tier>=2&&(actor.restingTicks??0)>=sleepTicks
            return {id,tier,think,animate,sleep,shadow:casting.has(actor)}
        })
    }
    return {plan}
}

interface PeekActor {
    position:{x:number,z:number}
    velocity:{x:number,z:number}
    grounded:boolean
    slide?:boolean
    mantle?:boolean
}
// Move the actual collider via regular strafe inputs. No separate eye offset
// or privileged movement is sent to the server.
export function createQuickPeek(){

  let side=0,previous=0,originX=0,originZ=0,angle=0,age=0,returning=false
  function reset(){side=previous=0}
  function update(dt:number,keys:Set<string>,player:PeekActor,yaw:number,enabled=true){
    if(!enabled){reset();return keys}
    const pressed=Number(keys.has('KeyE'))-Number(keys.has('KeyQ'))
    const start=pressed&&pressed!==previous
    previous=pressed
    if(!side&&!start)return keys
    const {position:p,velocity:v}=player
    if(!player.grounded||player.slide||player.mantle||keys.has('KeyA')||keys.has('KeyD')||
       keys.has('KeyW')||keys.has('KeyS')||keys.has('Space')||(keys.has('KeyQ')&&keys.has('KeyE'))){
      side=0
      return keys
    }
    if(start){
      side=pressed
      originX=p.x
      originZ=p.z
      angle=yaw
      age=0
      returning=false
    }
    if(!pressed&&!returning){returning=true;age=0}
    age+=dt
    const dx=Math.cos(angle)*side,dz=-Math.sin(angle)*side
    const travel=(p.x-originX)*dx+(p.z-originZ)*dz
    const speed=(v.x*dx+v.z*dz)*(returning?-1:1)
    const remaining=returning?travel:.94-travel
    // Brake before the target, abort on a blocked return or significant turn.
    if(Math.cos(yaw-angle)<.94||Math.abs(travel)>1.45||(returning&&age>.48)){
      side=0
      return keys
    }
    if(remaining<=.025+Math.max(0,speed)*(Math.max(0,speed)/168+dt*.45)||(!returning&&age>.4)){
      if(returning)side=0
      return keys
    }
    const output=new Set(keys)
    output.add((returning?-side:side)>0?'KeyD':'KeyA')
    return output
  }
  return {update,reset}
}
