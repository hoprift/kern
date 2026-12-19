import type {WorldExpectation} from './forma/package.ts'
import {pins,worldKey} from './forma/profile.ts'
import type {MissionOptions} from './forma-mission.ts'

/** In-memory transport for the verified output of Forma's Studio worker. */
export interface MissionBundle {
  pin:{world:{id:string;revision:number};manifestHash:string;sourceHash?:string;assets?:Record<string,number>}
  files:Record<string,string>
  options:MissionOptions
}
export function missionSource(bundle:MissionBundle){
  const {pin,files}=bundle
  if(!pin||!files||!['studio','marea'].includes(pin.world.id)||!Number.isSafeInteger(pin.world.revision)||
      !/^[a-f0-9]{64}$/.test(pin.manifestHash))throw Error('Forma-Paket oder Revision fehlt')
  const base='forma-memory/'+pin.manifestHash+'/'
  const fetchFile:typeof fetch=async input=>{
    const url=String(input)
    const name=url.slice(base.length)
    if(!url.startsWith(base)||!Object.hasOwn(files,name)||typeof files[name]!=='string')return new Response(null,{status:404})
    const data=atob(files[name])
    const bytes=new Uint8Array(data.length)
    for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i)
    return new Response(bytes)
  }
  const expect:WorldExpectation={...pins(pin),requiredMarkers:['spawn','goal']}
  return {base,expect,revision:worldKey(pin),fetch:fetchFile}
}
