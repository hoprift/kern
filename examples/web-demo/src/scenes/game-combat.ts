import * as T from 'three'
import type {Combat} from '../../../../packages/engine-runtime/src/game-definition.ts'
import {combatStatus} from '../../../../packages/engine-runtime/src/game.ts'

function part(parent:T.Group,material:T.Material,w:number,h:number,d:number,x:number,y:number,z:number){
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material)
  mesh.position.set(x,y,z)
  mesh.castShadow=true
  parent.add(mesh)
  return mesh
}
function beam(parent:T.Group,color:number){
  const mesh=new T.Mesh(new T.CylinderGeometry(.035,.035,1,8),new T.MeshBasicMaterial({color}))
  const up=new T.Vector3(0,1,0),dir=new T.Vector3()
  parent.add(mesh)
  return (a:T.Vector3,b:T.Vector3,visible:boolean)=>{
    mesh.visible=visible
    if(!visible)return
    dir.subVectors(b,a)
    mesh.position.lerpVectors(a,b,.5)
    mesh.scale.y=dir.length()
    mesh.quaternion.setFromUnitVectors(up,dir.normalize())
  }
}
export function encounter(stage:T.Group,c:Combat,hero:T.Object3D,camera:T.Camera,hz:number,arena:boolean,base?:T.Vector3){
  const dark=new T.MeshStandardMaterial({color:0x172037,metalness:.45})
  const cyan=new T.MeshBasicMaterial({color:0x4afaff})
  const pulse=beam(stage,0x68ffff)
  const chest=new T.Vector3()
  // Arena markings and overhead frames are visual guides only.
  if(arena)for(const z of [-3,-11,-19,-27]) {
    for(const side of [-1,1]){
      part(stage,dark,.55,6,.65,side*6.6,3,z)
      part(stage,cyan,.07,5,.25,side*6.3,3,z)
      part(stage,cyan,.24,.05,2,side*4.4,.03,z)
    }
    part(stage,dark,13.7,.45,.6,0,6,z)
    part(stage,cyan,11,.08,.23,0,5.75,z)
  }
  const drones=c.enemies.map((e,i)=>{
    const root=new T.Group(),body=new T.Group(),bar=new T.Group()
    const ranged=e.range>5
    const armor=new T.MeshStandardMaterial({color:ranged?0x7761e6:[0xff603a,0xe6427f,0xff9f25][i%3],roughness:.4})
    const eye=new T.MeshBasicMaterial({color:0xff4050})
    stage.add(root)
    root.add(body,bar)
    part(body,dark,.82,.62,.7,0,0,0)
    part(body,armor,.86,.18,.76,0,.32,0)
    part(body,eye,.63,.115,.08,0,.06,.36)
    part(body,eye,.32,.11,.34,0,-.35,0)
    for(const side of [-1,1]){
      if(ranged){
        part(body,dark,.24,.25,1.05,side*.64,.12,.19)
        part(body,cyan,.14,.12,.07,side*.64,.12,.73)
      }else if(e.range<2){
        part(body,armor,.12,.42,.6,side*.57,-.19,.47).rotation.x=.4
      }
      part(body,armor,.23,.55,.72,side*.49,.04,0).rotation.z=side*-.24
      part(body,dark,.14,.53,.42,side*.59,-.15,0).rotation.z=side*.24
      part(body,eye,.07,.45,.06,side*.47,.52,-.22).rotation.z=-side*.44
    }
    const ring=new T.Mesh(new T.RingGeometry(e.range-.09,e.range,64),
      new T.MeshBasicMaterial({color:0xff4821,side:T.DoubleSide}))
    ring.rotation.x=-Math.PI/2
    ring.position.y=.065
    root.add(ring)
    part(bar,dark,1.3,.14,.04,0,0,0)
    const hp=part(bar,eye,1.2,.08,.05,0,0,.01)
    bar.position.y=2.05
    const shot=beam(stage,0xff4920)
    const origin=new T.Vector3()
    return (a:NonNullable<ReturnType<typeof combatStatus>>['enemies'][number],time:number,hit:boolean,wave:number,melee:boolean,hidden:boolean,yaw?:number)=>{
      root.position.set(a.x,a.y,a.z)
      body.position.y=1.15+.09*Math.sin(time*3+i)
      origin.copy(root.position).add(body.position)
      root.visible=!hidden&&(a.health>0||a.flash>0)
      body.rotation.y=yaw??Math.atan2(chest.x-a.x,chest.z-a.z)
      body.scale.setScalar(a.health?1:a.flash/(hz*.13))
      bar.visible=a.health>0
      body.rotation.x=-.27*Math.min(1,a.flash/(hz*.12))
      bar.quaternion.copy(camera.quaternion)
      hp.scale.x=a.health/(e.health+Math.min(wave-1,12)*5)
      hp.position.x=(hp.scale.x-1)*.6
      ring.visible=a.mode==='windup'
      eye.color.setHex(a.flash?0xffffff:ring.visible?0xffab0a:0xff3559)
      armor.emissive.setHex(a.flash?0xff8224:ring.visible?0xb22a05:0x180707)
      armor.emissiveIntensity=a.flash?Math.min(1,a.flash/(hz*.1)):1
      const target=base??chest
      shot(origin,target,e.range>=2&&a.mode==='recover'&&a.ticks>Math.ceil(e.cooldownMs*hz/1000)-.12*hz&&origin.distanceTo(target)<=e.range+.1)
      if(hit)pulse(chest,origin,!melee&&!!a.flash)
    }
  })
  return (s:NonNullable<ReturnType<typeof combatStatus>>,time:number,wave=1,melee=false,hidden=false,guards?:{yaw:number}[])=>{
    chest.copy(hero.position)
    chest.y+=1.1
    pulse(chest,chest,false)
    drones.forEach((draw,i)=>draw(s.enemies[i],time,s.target===s.enemies[i].id,wave,melee,hidden,guards?.[i].yaw))
  }
}
