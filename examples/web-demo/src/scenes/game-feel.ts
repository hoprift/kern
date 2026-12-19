import {Vector3,type Object3D,type Group} from 'three'
import {Spray} from '../ambience.ts'
import {el} from '../ui.ts'
import type {AnimatedModel} from '../anim-three.ts'
import type {SceneContext} from './types.ts'
import type {combatStatus,kitStatus} from '../../../../packages/engine-runtime/src/game.ts'
import type {CharacterState} from '../../../../packages/engine-runtime/src/character.ts'

type Fight=ReturnType<typeof combatStatus>
type Kit=ReturnType<typeof kitStatus>|null

// Restore the sampled locomotion pose before the next mixer evaluation.
function actionLayer(model:AnimatedModel){
  const bones=['spine','chest','head','upperArm_L','upperArm_R','lowerArm_L','lowerArm_R',
    'upperLeg_L','upperLeg_R','lowerLeg_L','lowerLeg_R'].map(name=>model.bone(name))
  const saved=bones.map(b=>b.quaternion.clone())
  const [spine,chest,head,left,right,elbowL,elbowR,legL,legR,kneeL,kneeR]=bones
  let applied=false
  return {
    restore(){
      if(applied)bones.forEach((b,i)=>b.quaternion.copy(saved[i]))
      applied=false
    },
    pose(attack:number,hurt:number,roll:number,run:number,load:number,melee:boolean,land:number){
      bones.forEach((b,i)=>saved[i].copy(b.quaternion))
      applied=true
      spine.rotateX(.13*run+.66*roll+.24*land-.23*hurt)
      chest.rotateY((melee?-.85:-.23)*attack+.25*hurt)
      chest.rotateX(.36*roll-.15*attack)
      head.rotateX(-.09*run+.65*roll+.2*hurt)
      for(const limb of [legL,legR])limb.rotateX(-.94*roll)
      for(const knee of [kneeL,kneeR])knee.rotateX(.96*roll)
      right.rotateX(-1.48*attack-.8*roll-.42*load)
      left.rotateX(-(melee?.25:1.04)*attack-.75*roll-.58*load)
      right.rotateZ(-.35*hurt)
      left.rotateZ(.35*hurt)
      elbowL.rotateX(-.45*attack-.6*roll-.75*load-.22*run)
      elbowR.rotateX(-.25*attack-.8*roll-.86*load-.22*run)
    }
  }
}

export function gameFeel(ctx:SceneContext,stage:Group,hero:Object3D,model:AnimatedModel|null,hz:number){
  const {viewport:v,atmosphere:env}=ctx
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const layer=model?actionLayer(model):undefined
  const sparks=new Spray('sparks')
  stage.add(sparks.points)
  const impact=new Vector3(),projected=new Vector3(),source=new Vector3()
  const label=el('div',{className:'game-damage',hidden:true})
  const flash=el('div',{className:'game-flash',hidden:true})
  document.getElementById('viewport')!.append(label,flash)
  let previous:Fight=null,oldKit:Kit=null,life=0,fired=0,outcome=0,last=-1
  let shot=-10,hurt=-10,land=-10,now=0,run=0
  function reset(){
    layer?.restore()
    previous=oldKit=null
    last=-1
    run=0
    shot=hurt=land=-10
    flash.hidden=label.hidden=true
    sparks.clear()
    v.rig.trauma=0
  }
  function shake(force:number){
    if(!reduced&&v.rig.mode.kind==='third'&&v.cameraMode!=='orbit')v.rig.shake(force)
  }
  return {
    reset,
    update(state:Uint32Array,fight:Fight,kit:Kit,st:CharacterState|null){
      layer?.restore()
      const [result,tick,hp,,,mask]=state
      now=tick/hz
      const jump=tick<last||tick-last>hz*.4
      if(jump)reset()
      const dt=last<0?0:(tick-last)/hz
      if(dt>0){
        if(hp<life||(kit&&oldKit&&kit.base<oldKit.base)){
          hurt=now
          shake(.4)
          env.sound?.play('impact',hero.position)
        }
        if(st?.landed){land=now;shake(.14)}
        if(kit?.roll&&!oldKit?.roll)env.sound?.play('roll',hero.position)
        if(kit?.loading&&!oldKit?.loading)env.sound?.play('reload',hero.position)
        if(mask!==fired&&!result)env.sound?.play('gate',hero.position)
        if(result&&!outcome)env.sound?.play(result===1?'victory':'alarm',hero.position)
        if(fight&&previous){
          const before=previous
          for(const [i,a] of fight.enemies.entries()){
            const b=before.enemies[i]
            const lost=b.health-a.health
            if(a.mode==='recover'&&b.mode!=='recover'){
              source.set(a.x,a.y+1,a.z)
              env.sound?.play('shot',source,.66)
            }
            if(lost<=0&&!(a.id===fight.target&&kit&&oldKit&&kit.wave>oldKit.wave))continue
            shot=now
            impact.set(a.x,a.y+1.15,a.z)
            label.textContent='−'+(lost>0?lost:b.health)
            env.sound?.play(kit?.melee?'strike':'shot',hero.position)
            env.sound?.play('impact',impact,1.35)
            shake(kit?.melee?.29:.17)
          }
        }
        run+=(Math.min(1,Math.max(0,((st?.speed??0)-3)/4))-run)*(1-Math.exp(-11*dt))
      }
      if(jump)run=Math.min(1,Math.max(0,((st?.speed??0)-3)/4))
      if(env.cfg.particles&&!reduced)sparks.update(dt,impact,now-shot<.095?620:0)
      else sparks.clear()
      if(v.cameraMode==='third-person'||v.cameraMode==='third-person.shoulder'){
        v.rig.fov.boost=reduced?0:run*9+Math.max(0,1-(now-shot)*7)*3
        v.rig.fov.speed=6
        v.rig.fov.rate=7
      }
      flash.hidden=now-hurt>.35||reduced
      if(!flash.hidden)flash.style.opacity=String(Math.max(0,1-(now-hurt)/.35))
      last=tick;life=hp;previous=fight;oldKit=kit;outcome=result;fired=mask
      // Only hold the pose. Input, collisions and replay ticks continue.
      return jump&&tick>0?.25:!reduced&&now-shot<.05?0:dt
    },
    pose(){
      const roll=oldKit?.roll?Math.sin(Math.PI*Math.min(1,oldKit.roll/Math.max(1,Math.floor(hz*.4)))):0
      const recoil=Math.max(0,1-Math.max(0,now-shot-.05)/.24)
      layer?.pose(recoil,Math.max(0,1-(now-hurt)/.24),roll,run,oldKit?.loading?Math.sin(Math.PI*oldKit.loading/hz):0,
        !!oldKit?.melee,Math.max(0,1-(now-land)/.18))
    },
    project(){
      const age=now-shot
      if(age>.62){label.hidden=true;return}
      projected.copy(impact)
      projected.y+=1+(reduced?0:age)
      projected.project(v.camera)
      label.hidden=Math.abs(projected.z)>1||Math.abs(projected.x)>.98||Math.abs(projected.y)>.96
      label.style.left=50+projected.x*50+'%'
      label.style.top=50-projected.y*50+'%'
      label.style.opacity=String(Math.min(1,(.62-age)*5))
    },
    dispose(){
      reset()
      flash.remove()
      label.remove()
      if(v.cameraMode==='third-person'||v.cameraMode==='third-person.shoulder')Object.assign(v.rig.fov,{boost:0,speed:40,rate:3})
    }
  }
}
