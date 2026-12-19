import {Cache,Object3D,Vector3} from 'three'
import {missionSource,type MissionBundle} from '../../../../packages/engine-runtime/src/forma-bundle.ts'
import {loadForma} from '../../../../packages/engine-runtime/src/sdk.ts'
import {prepareMission} from '../../../../packages/engine-runtime/src/forma-mission.ts'
import {AssetCache,loadFormaWorld,type LoadWorldFn} from '../../../../packages/engine-runtime/src/forma/loader.ts'
import type {GameDefinition} from '../../../../packages/engine-runtime/src/game-definition.ts'
import {button,el,section} from '../ui.ts'
import type {SceneContext} from './types.ts'

// Use the trusted, bundled Forma runtime. Never import scripts from a supplied package.
const runtimes=import.meta.glob<{loadWorld:LoadWorldFn}>('../../worlds/*/forma-world.js')
let current:{bundle:MissionBundle;key:string;result:ReturnType<typeof prepareMission>}|undefined
let draft='Frostpine Pass'
export function hasMission(key:string){return current?.key===key}
export async function loadMission(ctx:SceneContext){
  const bundle=current!.bundle
  const source=missionSource(bundle)
  const runtime=await runtimes['../../worlds/kern-momiji-r4/forma-world.js']()
  // GLTFLoader uses Three's FileLoader directly, bypassing Forma's fetch callback.
  const loadWorld:LoadWorldFn=async(scene,base,opts)=>{
    const keys:string[]=[]
    try {
      for(const name of Object.keys(bundle.files).filter(n=>n.endsWith('.glb'))){
        const key='file:'+base+name
        Cache.add(key,await (await source.fetch(base+name)).arrayBuffer())
        keys.push(key)
      }
      return await runtime.loadWorld(scene,base,opts)
    }finally{for(const key of keys)Cache.remove(key)}
  }
  const loaded=await loadFormaWorld(ctx.viewport.root,source.base,{
    cache:new AssetCache(source.fetch),loadWorld,expect:source.expect,verify:true,signal:ctx.signal,
    worldOptions:{environment:false}
  })
  if(loaded.world.root instanceof Object3D)ctx.viewport.surfaces.bind(loaded.world.root,true)
  return loaded
}
function download(name:string,data:Blob){
  const url=URL.createObjectURL(data)
  el('a',{href:url,download:name}).click()
  URL.revokeObjectURL(url)
}
export function missionPanel(ctx:SceneContext,g:GameDefinition,apply:(g:GameDefinition)=>void){
  const prompt=el('textarea',{id:'forma-prompt',value:draft,rows:3,maxLength:1000})
  prompt.setAttribute('aria-label','Weltidee für Forma')
  const note=el('output',{id:'forma-report'})
  note.setAttribute('aria-live','polite')
  const file=el('input',{id:'forma-bundle',accept:'.json',type:'file',hidden:true})
  const create=button('Mit Forma erstellen',()=>void run())
  create.id='forma-create'
  const open=button('Paket laden',()=>file.click())
  file.onchange=()=>{const f=file.files?.[0];file.value='';if(f)void run(f)}
  async function run(local?:File){
    if(create.disabled||ctx.signal.aborted)return
    draft=prompt.value
    create.disabled=open.disabled=true
    note.textContent='Forma-Export und Wege werden geprüft …'
    try {
      let bundle:MissionBundle
      if(local){
        if(local.size>32*1024*1024)throw Error('Paket größer als 32 MiB')
        bundle=JSON.parse(await local.text())
      }else{
        const res=await fetch('/kern-forma',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({prompt:draft}),signal:ctx.signal})
        if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Lokalen Entwicklungsserver starten oder ein Forma-Paket laden.')
        const data=await res.json()
        if(!res.ok)throw Error(data.error??'Export fehlgeschlagen')
        bundle=data
      }
      const source=missionSource(bundle)
      const world=await loadForma(source.base,bundle.pin,{fetch:source.fetch,signal:ctx.signal})
      if(ctx.signal.aborted||file.disabled)return
      const result=prepareMission(ctx.runtime,world,bundle.options)
      current={bundle,key:world.revision,result}
      apply(result.definition)
    }catch(error){note.textContent=(error as Error).message}
    finally{if(!file.disabled)create.disabled=open.disabled=false}
  }
  const panel=section('Level aus Forma',prompt,create,open,file,note)
  if(current?.key===g.world){
    const {bundle,result}=current
    const r=result.report
    note.textContent=r.target+' Ziele · '+r.meters.toFixed(1)+' m · '+(r.ordered?'Feste Reihenfolge':'Freie Reihenfolge')+
      '\n'+r.spareSeconds.toFixed(1)+' s Zeitreserve im langsamsten Bot-Lauf'+
      '\nSieg und Replay bei 30, 60 und 120 Hz'+(r.bypass?'\nUmweg bei 60 Hz bestätigt':'')
    panel.append(button('Paket speichern',()=>download('forma-level.json',new Blob([JSON.stringify(bundle)],{type:'application/json'}))),
      button('Lauf speichern',()=>download('forma-lauf.rply',new Blob([new Uint8Array(result.replay)],{type:'application/octet-stream'}))))
    const alternate=result.alternateReplay
    if(alternate)panel.append(button('Umweg speichern',()=>download('forma-umweg.rply',new Blob([new Uint8Array(alternate)],{type:'application/octet-stream'}))))
  }else panel.append(el('p',{},'Beispiele · Marea, Copper Bend oder Welt mit Straße, Hügel und Bank.'))
  return panel
}

// Screen-space guidance only. The package owns all geometry, lighting, and props.
export function missionGuide(ctx:SceneContext,g:GameDefinition,hero:Object3D,centers:number[][]){
  const tag=el('div',{className:'forma-guide'})
  document.getElementById('viewport')!.append(tag)
  const p=new Vector3()
  const rules=g.objects.filter(o=>o.trigger)
  return {dispose:()=>tag.remove(),draw(mask:number,done:boolean){
    let best=Infinity,index=-1
    for(const [i,o] of rules.entries()){
      if((o.kind!=='gate'&&!(o.kind==='finish'&&g.player.controller==='vehicle'))||(mask&(1<<i))||o.trigger?.requires?.some(id=>!(mask&(1<<rules.findIndex(a=>a.id===id)))))continue
      const d=p.fromArray(centers[i]).distanceTo(hero.position)
      if(d<best){best=d;index=i}
    }
    tag.hidden=done||index<0
    if(tag.hidden)return
    p.fromArray(centers[index]);p.y+=1.8
    p.project(ctx.viewport.camera)
    const behind=p.z>1
    const x=behind?(p.x>0?5:95):Math.max(6,Math.min(94,50+p.x*50))
    tag.style.left=x+'%'
    tag.style.top=(behind?45:Math.max(12,Math.min(73,50-p.y*50)))+'%'
    tag.textContent=(behind?'↶ ': '◇ ')+(index+1)+' · '+Math.ceil(best)+' m'
  }}
}
