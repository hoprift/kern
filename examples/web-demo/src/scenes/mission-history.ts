import type {MissionBundle} from '../../../../packages/engine-runtime/src/forma-bundle.ts'
import type {prepareMission} from '../../../../packages/engine-runtime/src/forma-mission.ts'
import {compareMissions,reviseBundle} from '../../../../packages/engine-runtime/src/mission-edits.ts'
import {button,el,selectInput} from '../ui.ts'

export interface Checked {bundle:MissionBundle;key:string;result:ReturnType<typeof prepareMission>}
interface Version {bundle:MissionBundle;parent:number;label:string}
export interface Project {id:string;versions:Version[];head:number;revision:number}
interface Summary {id:string;label:string;updated:number;revision:number}

export function startProject(bundle:MissionBundle):Project{
  return {id:crypto.randomUUID(),head:0,revision:0,versions:[{bundle,parent:-1,label:'Original'}]}
}
export function appendVersion(project:Project,bundle:MissionBundle,label:string){
  const versions=[...project.versions,{bundle,parent:project.head,label}]
  return {...project,head:versions.length-1,versions}
}

async function database(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('kern-missions',1)
    req.onupgradeneeded=()=>{
      for(const name of ['projects','summaries'])req.result.createObjectStore(name,{keyPath:'id'})
    }
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  })
}
async function read<T>(store:string,id?:string){
  const db=await database()
  try{
    const table=db.transaction(store).objectStore(store)
    const req=id?table.get(id):table.getAll()
    return await new Promise<T>((resolve,reject)=>{
      req.onerror=()=>reject(req.error)
      req.onsuccess=()=>resolve(req.result)
    })
  }finally{db.close()}
}
export async function saveProject(project:Project,title:string){
  const db=await database()
  const next={...project,revision:project.revision+1}
  try{
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(['projects','summaries'],'readwrite')
      const table=tx.objectStore('summaries')
      const req=table.get(project.id)
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(tx.error??Error('Projekt wurde in einem anderen Tab geändert. Bitte neu öffnen.'))
      req.onsuccess=()=>{
        if((req.result?.revision??0)!==project.revision)return tx.abort()
        tx.objectStore('projects').put(next)
        table.put({id:project.id,revision:next.revision,label:title+' · V'+(project.head+1),updated:Date.now()})
      }
    })
    return next
  }finally{db.close()}
}

export function historyPanel(active:{project:Project;current:Checked}|undefined,
  check:(bundle:MissionBundle)=>Promise<Checked>,activate:(game:Checked,project:Project)=>Promise<void>,
  exportWorld:(prompt:string,from:string)=>Promise<MissionBundle>,signal:AbortSignal){
  const root=el('div',{className:'mission-history'})
  const status=el('output',{id:'mission-diff'})
  status.setAttribute('aria-live','polite')
  const projects=el('select',{id:'mission-projects'})
  projects.setAttribute('aria-label','Lokale Projekte')
  async function restore(project:Project,head=project.head){
    const game=await check(project.versions[head].bundle)
    await activate(game,{...project,head})
  }
  function action(id:string,label:string,work:()=>Promise<void>){
    const b=button(label,async()=>{
      if(root.inert||signal.aborted)return
      root.inert=true
      status.textContent='Prüfe Spiel und Replays …'
      try{await work()}catch(e){status.textContent=(e as Error).message}
      finally{root.inert=false}
    })
    b.id='mission-'+id
    return b
  }
  const reopen=action('reopen','Öffnen',async()=>{
    const project=await read<Project>('projects',projects.value)
    await restore(project)
  })
  const saved=el('div',{hidden:true},el('strong',{},'Lokale Projekte'),projects,reopen)
  void read<Summary[]>('summaries').then(rows=>{
    for(const row of rows.sort((a,b)=>b.updated-a.updated))
      projects.append(el('option',{value:row.id},row.label+' · '+new Date(row.updated).toLocaleString('de-DE')))
    saved.hidden=!rows.length
  }).catch(()=>{status.textContent='Lokaler Projektspeicher nicht verfügbar.'})
  if(active){
    const {project,current}=active
    const {versions,head}=project
    const input=el('textarea',{id:'mission-edit',rows:3,maxLength:400,placeholder:'Z. B. „Mach es Nacht und gib mir 90 Sekunden.“'})
    input.setAttribute('aria-label','Folgeprompt')
    let pending:{game:Checked;label:string}|undefined
    const apply=action('apply','Übernehmen',async()=>{
      if(pending)await activate(pending.game,appendVersion(project,pending.game.bundle,pending.label))
    })
    function reset(){pending=undefined;apply.disabled=true;status.textContent=''}
    reset()
    input.oninput=reset
    const preview=action('preview-edit','Änderung prüfen',async()=>{
      pending=undefined;apply.disabled=true
      const label=input.value.trim()
      const edit=await reviseBundle(current.bundle,label,exportWorld)
      const game=await check(edit.bundle)
      const diff=compareMissions(current.result,game.result)
      if(signal.aborted||label!==input.value.trim())return
      status.textContent=[...edit.changes,diff.worldChanged?'Forma-Welt aktualisiert':'Welt unverändert',
        ...game.result.report.changes,diff.tests+' Siege mit Replay · '+diff.seconds+' s · '+diff.health+' Restleben',
        ...diff.warnings].join('\n')
      pending={game,label}
      apply.disabled=false
    })
    const cancel=button('Verwerfen',()=>{reset();input.value=''})
    cancel.id='mission-cancel'
    const undo=action('undo','Rückgängig',()=>restore(project,versions[head].parent))
    undo.disabled=versions[head].parent<0
    const child=versions.map(v=>v.parent).lastIndexOf(head)
    const redo=action('redo','Wiederholen',()=>restore(project,child))
    redo.disabled=child<0
    const picker=selectInput(versions.map((v,i)=>[String(i),'V'+(i+1)+(i?' von V'+(v.parent+1):'')+' · '+v.label]),String(head),()=>{})
    picker.id='mission-versions'
    picker.setAttribute('aria-label','Version')
    root.append(el('strong',{id:'mission-revision'},'Spiel ändern · V'+(head+1)),input,preview,status,apply,cancel,
      el('div',{},undo,redo),picker,action('restore','Version laden',()=>restore(project,Number(picker.value))))
  }else root.append(status)
  root.append(saved)
  return root
}
