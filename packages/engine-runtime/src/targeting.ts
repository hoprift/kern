type Location = {x:number,y:number,z:number}
interface Targeting<T> {
    origin:Location
    reach:number
    heading?:number
    pitch?:number
    /** Target the origin instead of sweeping against a body. */
    point?:boolean
    body:(candidate:T)=>{height:number,radius:number,half:number}|undefined
    clear?:(candidate:T,height:number)=>boolean
    /** Extra horizontal search distance for bodies larger than the default. */
    padding?:number
}

/** Forward is -Z at yaw 0. Ties resolve in input order. */
export function selectMeleeTarget<T extends Location>(candidates:Iterable<T>,options:Targeting<T>){
    const {origin:p,reach,heading,pitch,point,padding=1.5}=options
    const yaw=heading??0,sin=Math.sin(yaw),cos=Math.cos(yaw)
    let target:T|undefined,best=Infinity
    for(const a of candidates){
        const dx=a.x-p.x,dz=a.z-p.z,flat=Math.hypot(dx,dz)
        if(flat>reach+padding)continue
        const body=options.body(a)
        if(!body)continue
        const {height,radius:r,half:h}=body
        const facing=-(dx*sin+dz*cos),side=Math.abs(dx*cos-dz*sin),dy=a.y+height-p.y-.95
        if(point){
            if(Math.hypot(flat,a.y-p.y)>reach||heading!==undefined&&facing<flat*.57)continue
        }else{
            if(Math.hypot(Math.max(0,flat-r),Math.max(0,Math.abs(dy)-h))>reach)continue
            if(heading!==undefined&&(facing<0||side>r+.13+facing*.16))continue
            if(pitch!==undefined){
                const aim=Math.atan2(dy,Math.max(1.05,flat)),margin=Math.atan2(h,Math.max(.7,flat))
                if(aim>pitch+.55+margin||aim<pitch-.72-margin)continue
            }
        }
        const score=flat+(heading===undefined?0:side*1.35)+Math.abs(dy)*.18
        if(score<best&&(!options.clear||options.clear(a,height))){target=a;best=score}
    }
    return target
}

/** Sample occlusion between hands and target, excluding endpoints. */
export function clearSegment(p:Location,target:Location,height:number,
    blocked:(x:number,y:number,z:number)=>boolean,spacing=.15,originHeight=1){
    const dx=target.x-p.x,dz=target.z-p.z
    const steps=Math.max(2,Math.ceil(Math.hypot(dx,dz)/spacing))
    if(!(spacing>0)||!Number.isSafeInteger(steps)||steps>100000)return false
    for(let i=1;i<steps;i++){
        const t=i/steps
        if(blocked(p.x+t*dx,p.y+originHeight+(target.y+height-p.y-originHeight)*t,p.z+t*dz))return false
    }
    return true
}

/** Transform the swept segment into unit-sphere coordinates. */
export function segmentHitsBody(from:Location,to:Location,a:Location,height:number,r:number,h:number){
    if(!(r>0&&h>0))return false
    const x=(from.x-a.x)/r,y=(from.y-a.y-height)/h,z=(from.z-a.z)/r
    const u=(to.x-from.x)/r,v=(to.y-from.y)/h,w=(to.z-from.z)/r
    const t=Math.max(0,Math.min(1,-(x*u+y*v+z*w)/(u*u+v*v+w*w||1)))
    return (x+t*u)**2+(y+t*v)**2+(z+t*w)**2<=1
}
