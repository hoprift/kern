import {Group,MeshStandardMaterial} from 'three'
import {GraphPlayer,type AnimatedModel} from '../anim-three.ts'
import {characterParams,LOCOMOTION} from '../../../../packages/engine-runtime/src/animation/presets.ts'
import type {NPCState} from '../../../../packages/engine-runtime/src/npcs.ts'
import {Figure} from './character.ts'

export function companions(stage:Group,models:(AnimatedModel|null)[]){
  const actors=models.map((model,i)=>{
    const fallback=model?null:new Figure()
    const root=model?.root??fallback!.root
    const animator=model?new GraphPlayer(model,LOCOMOTION.graph):null
    if(model){
      const mat=(model.skinned.material as MeshStandardMaterial).clone()
      mat.color.set([0x50e9d8,0xffbc53,0xab9aff,0x82cdff][i%4])
      mat.emissive.copy(mat.color).multiplyScalar(.1)
      model.skinned.material=mat
    }
    stage.add(root)
    return {root,animator,fallback}
  })
  return {
    draw(state:NPCState,dt:number){
      state.people.forEach(({mode,x,y,z,yaw,speed},i)=>{
        const {root,animator,fallback}=actors[i]
        root.visible=mode!=='safe'&&mode!=='down'
        root.position.set(x,y,z)
        root.rotation.y=yaw
        const crouching=mode==='wait'||mode==='cover'
        if(animator){
          if(dt>0)animator.graph.update(Math.min(dt,.1),characterParams({speed,grounded:true,crouching,jumped:false,airTime:0,velocity:[0,0,0]}))
          animator.apply(speed)
        }else fallback!.update({grounded:true,height:crouching?1.25:1.8,speed},dt)
      })
    },
    dispose(){for(const actor of actors)actor.animator?.dispose()}
  }
}
