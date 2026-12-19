import {characterArray} from './character.ts'
import {orbit} from './camera/modes.ts'
import type {CameraMode,V3} from './camera/types.ts'

export const GRIP_ACTION={grab:1<<28,throw:1<<29,pull:1<<30} as const
const moves=['standard','agile','heavy','parkour'] as const
const views=['third-person','first-person','top','isometric','side'] as const
const themes=['classic','ember','ice'] as const
export interface Experience{
  movement?:typeof moves[number]
  speed?:number
  jump?:number
  view?:typeof views[number]
  theme?:typeof themes[number]
  music?:boolean
  map?:boolean
  zones?:{object:string;radius:number;view?:typeof views[number];volume?:number;echo?:boolean}[]
}
const view={type:'string',enum:views}
export const experienceSchema={type:'object',additionalProperties:false,properties:{
  movement:{type:'string',enum:moves},view,theme:{type:'string',enum:themes},
  speed:{type:'number',minimum:.5,maximum:1.5},jump:{type:'number',minimum:.5,maximum:1.5},
  music:{type:'boolean'},map:{type:'boolean'},
  zones:{type:'array',maxItems:16,items:{type:'object',additionalProperties:false,required:['object','radius'],
    properties:{object:{type:'string'},radius:{type:'number',minimum:.5,maximum:100},view,
      volume:{type:'number',minimum:0,maximum:1},echo:{type:'boolean'}}}}
}}
function record(value:unknown,keys:object){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>Object.hasOwn(keys,k))
}
function range(n:number,min:number,max:number){return Number.isFinite(n)&&n>=min&&n<=max}
export function checkExperience(p:Experience,objects:string[]){
  if(!record(p,experienceSchema.properties)||p.movement!==undefined&&!moves.includes(p.movement)||
    p.view!==undefined&&!views.includes(p.view)||p.theme!==undefined&&!themes.includes(p.theme)||
    [p.speed,p.jump].some(n=>n!==undefined&&!range(n,.5,1.5))||
    [p.music,p.map].some(x=>x!==undefined&&typeof x!=='boolean'))throw Error('Spielprofil ungültig')
  if(p.zones!==undefined&&(!Array.isArray(p.zones)||p.zones.length>16||p.zones.some(z=>
    !record(z,experienceSchema.properties.zones.items.properties)||!objects.includes(z.object)||!range(z.radius,.5,100)||
    z.view!==undefined&&!views.includes(z.view)||z.volume!==undefined&&!range(z.volume,0,1)||z.echo!==undefined&&typeof z.echo!=='boolean')))
    throw Error('Kamera- oder Audiozone ungültig')
}
export function movementConfig(p:Experience={}){
  const fast=p.movement==='agile'||p.movement==='parkour',heavy=p.movement==='heavy'
  const speed=(p.speed??1)*(fast?1.12:heavy?.78:1)
  return characterArray({walk_speed:4*speed,run_speed:7*speed,ground_accel:fast?52:heavy?25:40,
    ground_decel:fast?62:heavy?32:50,jump_speed:6*(p.jump??1),jump_buffer:fast?.16:.12})
}
export function fixedView(id:'isometric'|'side'):CameraMode{
  const side=id==='side'
  const mode=orbit({yaw:side?0:Math.PI*.75,pitch:side?-.22:-.61548,distance:side?14:22,fov:side?43:32})
  return {kind:id,update(ctx,out){
    mode.update({...ctx,input:{lookX:0,lookY:0,zoom:ctx.input.zoom}},out)
    out.look[1]+=.55
    out.position[1]+=.55
    if(ctx.collide){
      let k=ctx.collide(out.look,out.position,.22)
      // When a side wall clips the frame, lift the boom while keeping the same azimuth.
      if(side&&k<.42){
        out.position[1]=out.look[1]+9
        out.position[2]=out.look[2]-5
        k=ctx.collide(out.look,out.position,.22)
      }
      for(let i=0;i<3;i++)out.position[i]=out.look[i]+(out.position[i]-out.look[i])*k
    }
  }}
}
export function bindZones(profile:Experience,objects:{id:string;center:V3}[]){
  const zones=profile.zones?.map(z=>({...z,point:objects.find(o=>o.id===z.object)!.center}))
  return (x:number,y:number,z:number)=>zones?.find(q=>Math.hypot(q.point[0]-x,q.point[1]-y,q.point[2]-z)<=q.radius)
}
