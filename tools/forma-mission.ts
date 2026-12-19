import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {missionSource,type MissionBundle} from '../packages/engine-runtime/src/forma-bundle.ts'
import {loadForma} from '../packages/engine-runtime/src/sdk.ts'
import {worldKey} from '../packages/engine-runtime/src/forma/profile.ts'

export async function exportMission(root:string,prompt:string,seconds=90,from?:string):Promise<MissionBundle>{
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1000||!Number.isInteger(seconds)||seconds<1||seconds>3600)
    throw Error('Forma erwartet eine Weltidee und 1 bis 3600 Sekunden')
  const cwd=resolve(process.env.FORMA_ROOT||join(root,'../agent-threejs-os'))
  if(!existsSync(join(cwd,'tools/studio-account.ts')))throw Error('Forma-Worker fehlt. FORMA_ROOT prüfen.')
  const temp=join(root,'.engine','forma-temp')
  mkdirSync(temp,{recursive:true})
  // Only restore layouts issued by the local worker. Clients never supply layout JSON.
  const layouts=join(root,'.engine','forma-layouts')
  let previousLayout:unknown
  if(from!==undefined){
    if(typeof from!=='string'||!/^[a-f0-9]{64}$/.test(from))throw Error('Ungültiger Forma-Ausgangsstand')
    const file=join(layouts,from+'.json')
    if(!existsSync(file))throw Error('Lokales Forma-Layout fehlt. Für Weltänderungen das ursprüngliche Projekt öffnen.')
    previousLayout=JSON.parse(readFileSync(file,'utf8'))
  }
  const marea=from===undefined&&/^marea$/i.test(prompt.trim())
  const output=await new Promise<string>((ok,fail)=>{
    const child=execFile(process.execPath,['--import','tsx','tools/studio-account.ts'],{
      cwd,windowsHide:true,timeout:30000,maxBuffer:32*1024*1024,encoding:'utf8',
      env:{TEMP:temp,TMP:temp,TMPDIR:temp,SystemRoot:process.env.SystemRoot,TSX_DISABLE_CACHE:'1'}
    },(error,stdout)=>{
      if(error)fail(Error(error.code===2?'Forma erkennt diese Weltvorgabe nicht oder lehnt sie ab.':'Forma-Export fehlgeschlagen. Worker und Abhängigkeiten prüfen.'))
      else ok(stdout)
    })
    child.stdin!.on('error',()=>{})
    child.stdin!.end(JSON.stringify({id:randomUUID(),owner:'kern-preview',previous:null,layout:previousLayout,prompt:marea?null:prompt}))
  })
  // Never expose the private editing archive or rebuild geometry from the layout.
  const {files,pin,layout}=JSON.parse(output)
  if(layout&&/^[a-f0-9]{64}$/.test(pin.manifestHash)){
    mkdirSync(layouts,{recursive:true})
    const path=join(layouts,pin.manifestHash+'.json')
    try{writeFileSync(path,JSON.stringify(layout),{flag:'wx'})}
    catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
  }
  return {files,pin,options:{title:layout?.name??'Marea',ordered:layout?.ordered??true,target:layout?.target,seconds}}
}

export async function missionWorld(bundle:MissionBundle){
  const source=missionSource(bundle)
  return loadForma(source.base,bundle.pin,{fetch:source.fetch})
}

export function storeMission(root:string,bundle:MissionBundle){
  const dir=join(root,'.engine','forma-games')
  mkdirSync(dir,{recursive:true})
  const world=join(dir,bundle.pin.manifestHash+'.json')
  const body=JSON.stringify(bundle)
  if(!existsSync(world))writeFileSync(world,body,{flag:'wx'})
  if(readFileSync(world,'utf8')===body)return world
  const file=join(dir,randomUUID()+'.json')
  writeFileSync(file,body,{flag:'wx'})
  return file
}

export async function cachedMission(root:string,key:string){
  const hash=/^(?:studio|marea)@\d+#([a-f0-9]{64})$/.exec(key)?.[1]
  if(!hash)return
  const path=join(root,'.engine','forma-games',hash+'.json')
  if(!existsSync(path))return
  const data=JSON.parse(readFileSync(path,'utf8'))
  if(worldKey(data.pin)!==key)throw Error('Abweichende Forma-Revision')
  return (await missionWorld(data)).layout
}
