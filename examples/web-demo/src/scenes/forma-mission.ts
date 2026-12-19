import {historyPanel,startProject,saveProject,type Project,type Checked} from './mission-history.ts'
let project:Project|undefined
import {palettes} from '../../../../packages/engine-runtime/src/presentation.ts'
import {blueprintFromPrompt} from '../../../../packages/engine-runtime/src/blueprint.ts'
import {planMission,planBlueprint,type MissionPlan} from '../../../../packages/engine-runtime/src/mission-plan.ts'
import {Cache,Matrix4,InstancedMesh,type Mesh,Object3D,Vector3} from 'three'
import {missionSource,type MissionBundle} from '../../../../packages/engine-runtime/src/forma-bundle.ts'
import {loadForma} from '../../../../packages/engine-runtime/src/sdk.ts'
import {prepareMission} from '../../../../packages/engine-runtime/src/forma-mission.ts'
import {AssetCache,loadFormaWorld,type LoadWorldFn} from '../../../../packages/engine-runtime/src/forma/loader.ts'
import type {GameDefinition} from '../../../../packages/engine-runtime/src/game-definition.ts'
import {button,el,section,selectInput} from '../ui.ts'
import type {SceneContext} from './types.ts'

// Use the trusted, bundled Forma runtime. Never import scripts from a supplied package.
const runtimes=import.meta.glob<{loadWorld:LoadWorldFn}>('../../worlds/*/forma-world.js')
let current:Checked|undefined
function previewPlan(value:string):MissionPlan{
  if(value.trimStart().startsWith('{'))return planBlueprint(JSON.parse(value))
  if(/minimap|minikarte|isometr|seitenansicht|side.?scroll|musik|crafting/i.test(value))return planBlueprint(blueprintFromPrompt(value))
  if(/samm|collect/i.test(value)&&/rett|rescue/i.test(value)&&/verteidig|defend/i.test(value))return planBlueprint(blueprintFromPrompt(value))
  return planMission(value)
}
let mode:'run'|'infiltration'|'prompt'='run',barrierId=''
let idea='Sammle drei Fundstücke in Marea und entkomme zwei Wachen in 60 Sekunden.'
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
export function missionBrief(g:GameDefinition){
  const plan=current?.key===g.world&&current.result.definition.title===g.title?current.result.report.plan:undefined
  if(!plan)return
  const label=el('small'),title=el('h2'),copy=el('p'),controls=el('footer')
  const box=el('aside',{className:'mission-brief'},label,title,copy,controls)
  if(g.presentation)box.style.setProperty('--tone',palettes[g.presentation.look].accent)
  const difficulty={easy:'Leicht',normal:'Normal',hard:'Schwer'}[plan.difficulty]
  label.textContent=plan.place+'   /   '+difficulty+'   /   '+g.seconds+' s'
  document.getElementById('viewport')!.append(box)
  return {dispose:()=>box.remove(),draw(tick:number,result:number,points:number,elapsed:number,hp:number){
    box.hidden=tick>0&&!result
    if(box.hidden)return
    box.dataset.result=String(result)
    if(result){
      title.textContent=['','Mission geschafft',g.squad?.exit?'Eskorte gescheitert':g.kit?.mode==='stealth'?'Entdeckt':g.kit?.mode==='defense'?'Basis verloren':'Besiegt','Zeit abgelaufen'][result]
      label.textContent=plan.place+'   /   '+plan.genre+'   /   '+difficulty
      copy.textContent=points+' Punkte   ·   '+elapsed.toFixed(1)+' s   ·   '+hp+' Leben'
      controls.textContent='R   ·   Noch einmal spielen'
    }else{
      label.textContent=plan.place+'   /   '+difficulty+'   /   '+g.seconds+' s'
      title.textContent=plan.genre
      copy.textContent=g.objective+(!plan.composition&&!plan.escort&&plan.pickups===plan.goals?' Am letzten Fundort erneut E drücken.':'')
      controls.textContent='P Start   ·   WASD Bewegen'+(plan.gates||plan.hold?'':'   ·   E Aktion')+
        (g.kit?.mode==='stealth'?'   ·   C Schleichen':plan.guards?'   ·   F Angriff':'')+
        (g.kit&&g.kit.mode!=='stealth'?'   ·   Q Rolle'+(plan.guards?'   ·   X Waffe   ·   T Nachladen   ·   H Heilung'+(plan.composition?'':'   ·   B '+(plan.protect?'Schild':'Boost')):''):'')
    }
  }}
}
function download(name:string,data:Blob){
  const url=URL.createObjectURL(data)
  el('a',{href:url,download:name}).click()
  URL.revokeObjectURL(url)
}
export function missionPanel(ctx:SceneContext,g:GameDefinition,apply:(g:GameDefinition)=>void){
  const prompt=el('textarea',{id:'forma-prompt',value:mode==='prompt'?idea:draft,rows:4,maxLength:1000})
  prompt.setAttribute('aria-label','Weltidee für Forma')
  const barrier=el('input',{id:'mission-barrier',placeholder:'Forma-Prop als Schranke (optional)',value:barrierId,hidden:mode!=='infiltration'})
  barrier.oninput=()=>{barrierId=barrier.value.trim()}
  const preview=el('output',{id:'mission-preview'})
  function update(){
    preview.hidden=mode!=='prompt'
    if(preview.hidden)return
    try{
      const p=previewPlan(prompt.value)
      if(p.composition){
        const b=p.composition.blueprint
        preview.textContent=p.place+' · '+b.objectives.length+' Aufträge · '+p.guards+' Wachen'+(b.night?' · Nachtfinale':'')+(b.progression?' · Inventar und Handel':'')
        return
      }
      const light={night:'Nacht',coast:'Mittag',alpine:'Morgen',dusk:'Dämmerung',storm:'Regen',sunset:'Abend'}[p.presentation.look]
      preview.textContent=light+' · '+p.genre+' · '+p.place+' · '+p.seconds+' s · '+p.goals+' Zielmarker · '+p.guards+' Wachen'+
        (p.pickups?' · '+p.pickups+' '+p.resource:'')+(p.escort?' · Evakuierung am Start':p.pickups===p.goals?(p.protect?' · Letzter Fundort ist Rettungspunkt':' · Letzter Fundort ist Ausgang'):'')
    }catch(error){preview.textContent=(error as Error).message}
  }
  prompt.oninput=update
  update()
  const select=selectInput([['prompt','Spiel aus Prompt'],['run','Ziellauf'],['infiltration','Infiltration · Schlüssel oder Kampf']],mode,value=>{
    if(mode==='prompt')idea=prompt.value
    else draft=prompt.value
    mode=value==='prompt'?'prompt':value==='infiltration'?'infiltration':'run'
    prompt.value=mode==='prompt'?idea:draft
    barrier.hidden=mode!=='infiltration'
    update()
  })
  select.id='mission-mode'
  const note=el('output',{id:'forma-report'})
  note.setAttribute('aria-live','polite')
  const file=el('input',{id:'forma-bundle',accept:'.json',type:'file',hidden:true})
  const create=button('Mit Forma erstellen',()=>void run())
  create.id='forma-create'
  const open=button('Paket laden',()=>file.click())
  file.onchange=()=>{const f=file.files?.[0];file.value='';if(f)void run(f)}
  async function exportWorld(prompt:string,from?:string,seconds?:number):Promise<MissionBundle>{
    const res=await fetch('/kern-forma',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({prompt,from,seconds}),signal:ctx.signal})
    if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Lokalen Entwicklungsserver starten oder ein Forma-Paket laden.')
    const data=await res.json()
    if(!res.ok)throw Error(data.error??'Export fehlgeschlagen')
    return data
  }
  async function check(bundle:MissionBundle):Promise<Checked>{
    const source=missionSource(bundle)
    const world=await loadForma(source.base,bundle.pin,{fetch:source.fetch,signal:ctx.signal})
    ctx.signal.throwIfAborted()
    return {bundle,key:world.revision,result:prepareMission(ctx.runtime,world,bundle.options)}
  }
  async function activate(game:Checked,next?:Project){
    if(ctx.signal.aborted||file.disabled)return
    const saved=next?await saveProject(next,game.result.definition.title):undefined
    if(ctx.signal.aborted||file.disabled)return
    project=saved
    current=game
    const {options}=game.bundle
    mode=options.blueprint?'prompt':options.mode??'run'
    if(mode==='prompt')idea=options.blueprint?JSON.stringify(options.blueprint):options.idea!
    else draft=options.title??draft
    barrierId=options.barrier??''
    apply(game.result.definition)
  }
  async function run(local?:File){
    if(create.disabled||ctx.signal.aborted)return
    if(mode==='prompt')idea=prompt.value
    else draft=prompt.value
    create.disabled=open.disabled=select.disabled=prompt.disabled=barrier.disabled=true
    history.inert=true
    note.textContent='Forma-Export und Wege werden geprüft …'
    try {
      let bundle:MissionBundle
      if(local){
        if(local.size>32*1024*1024)throw Error('Paket größer als 32 MiB')
        bundle=JSON.parse(await local.text())
      }else{
        const plan=mode==='prompt'?previewPlan(idea):undefined
        bundle=await exportWorld(plan?.worldPrompt??draft,undefined,plan?.seconds)
        bundle.options=plan?.composition?{blueprint:plan.composition.blueprint}:{...bundle.options,mode,idea:plan?idea:undefined,barrier:mode==='infiltration'&&barrierId||undefined}
      }
      await activate(await check(bundle),bundle.options.mode==='prompt'?startProject(bundle):undefined)
    }catch(error){note.textContent=(error as Error).message}
    finally{history.inert=false;if(!file.disabled)create.disabled=open.disabled=select.disabled=prompt.disabled=barrier.disabled=false}
  }
  const panel=section('Level aus Forma',select,prompt,preview,barrier,create,open,file,note)
  const active=current&&project&&current.key===g.world&&JSON.stringify(current.result.definition)===JSON.stringify(g)?{current,project}:undefined
  const history=historyPanel(active,check,activate,exportWorld,ctx.signal)
  panel.children[0].after(history)
  if(active)history.after(el('strong',{},'Neues Spiel'))
  if(current?.key===g.world&&current.result.definition.title===g.title){
    const {bundle,result}=current
    const r=result.report
    note.textContent=r.target+' Ziele · '+r.meters.toFixed(1)+' m · '+(r.ordered?'Feste Reihenfolge':'Freie Reihenfolge')+
      '\n'+r.spareSeconds.toFixed(1)+' s Zeitreserve im langsamsten Bot-Lauf'+
      '\nSieg und Replay bei 30, 60 und 120 Hz'+(r.bypass?'\nUmweg bei 60 Hz bestätigt':'')
    panel.append(button('Paket speichern',()=>download('forma-level.json',new Blob([JSON.stringify(bundle)],{type:'application/json'}))),
      button('Lauf speichern',()=>download('forma-lauf.rply',new Blob([new Uint8Array(result.replay)],{type:'application/octet-stream'}))))
    if(r.plan?.hold)note.textContent=r.plan.genre+' · Sieg und Replay bei 30, 60 und 120 Hz'
    if(r.strategies)note.textContent='Gehen und Sprint · Sieg und Replay bei 30, 60 und 120 Hz'
    if(r.balance)note.textContent+='\nWaffe, Rüstung und Vergleich ohne Upgrades bestanden'
    if(r.plan)note.textContent+='\n'+[...r.changes,'Restleben im schwächsten Lauf · '+r.health].join('\n')
    const combat=result.combatReplay
    if(combat){
      note.textContent+='\nBeide Siege geprüft · F für Angriff, E für Interaktion'
      panel.append(button('Kampf speichern',()=>download('forma-kampf.rply',new Blob([new Uint8Array(combat)],{type:'application/octet-stream'}))))
    }
    const alternate=result.alternateReplay
    if(alternate)panel.append(button('Umweg speichern',()=>download('forma-umweg.rply',new Blob([new Uint8Array(alternate)],{type:'application/octet-stream'}))))
  }else panel.append(el('p',{},'Beispiele · Marea, Copper Bend oder Welt mit Straße, Hügel und Bank.'))
  return panel
}

// Recompute from the fired mask so a restart or replay seek also restores props.
export function missionProps(world:object,g:GameDefinition){
  const rules=g.objects.filter(o=>o.trigger)
  const lookup=world as {prop?:(id:string)=>{mesh:Mesh;index:number;matrix:Matrix4}|null}
  const hidden=new Matrix4().makeScale(0,0,0)
  const bindings=rules.flatMap((o,i)=>{
    const id=o.trigger?.hideProp
    if(!id)return []
    const hit=lookup.prop?.(id)
    if(!hit)throw Error('Forma-Prop fehlt im Modell · '+id)
    const {mesh,index,matrix}=hit
    const close=rules.findIndex(a=>a.trigger?.showProp===id)
    let visible=true
    return [(mask:number)=>{
      const show=!(mask&(1<<i))||(close>=0&&!!(mask&(1<<close)))
      if(show===visible)return
      visible=show
      if(mesh instanceof InstancedMesh){
        mesh.setMatrixAt(index,show?matrix:hidden)
        mesh.instanceMatrix.needsUpdate=true
      }else mesh.visible=show
    }]
  })
  return (mask:number)=>{for(const update of bindings)update(mask)}
}

// Screen-space guidance only. The package owns all geometry, lighting, and props.
export function missionGuide(ctx:SceneContext,g:GameDefinition,hero:Object3D,centers:number[][]){
  const tag=el('div',{className:'forma-guide'})
  document.getElementById('viewport')!.append(tag)
  const p=new Vector3()
  const rules=g.objects.filter(o=>o.trigger)
  return {dispose:()=>tag.remove(),draw(mask:number,done:boolean,amount:number,points:number,enemies?:{x:number;y:number;z:number;health:number}[]){
    let best=Infinity,index=-1
    const guard=g.combat?.clear?enemies?.find(e=>e.health>0):undefined
    for(const [i,o] of rules.entries()){
      if(guard&&o.kind==='finish')continue
      const t=o.trigger!
      if(g.combat&&o.kind==='pickup'&&rules.some(r=>r.trigger?.minScore!==undefined&&points>=r.trigger.minScore))continue
      if((t.cost??0)>amount||(t.minScore??0)>points)continue
      if((t.on!=='use'&&o.kind!=='gate'&&!(o.kind==='finish'&&g.player.controller==='vehicle'))||(mask&(1<<i))||o.trigger?.requires?.some(id=>!(mask&(1<<rules.findIndex(a=>a.id===id)))))continue
      const d=p.fromArray(centers[i]).distanceTo(hero.position)
      if(d<best){best=d;index=i}
    }
    tag.hidden=done||index<0&&!guard
    if(tag.hidden)return
    if(index<0&&guard){
      p.set(guard.x,guard.y,guard.z)
      best=p.distanceTo(hero.position)
    }else p.fromArray(centers[index])
    p.y+=1.8
    p.project(ctx.viewport.camera)
    const behind=p.z>1
    const x=behind?(p.x>0?5:95):Math.max(6,Math.min(94,50+p.x*50))
    tag.style.left=x+'%'
    tag.style.top=(behind?45:Math.max(12,Math.min(73,50-p.y*50)))+'%'
    tag.textContent=(behind?'↶ ': '◇ ')+(index<0?'Wache':rules[index].id==='camp'?'Lager':g.squad?.people.some(n=>n.join===rules[index].id)?'Person':rules[index].kind==='pickup'?g.resource+' '+(index+1):rules[index].kind==='finish'?(g.squad?.exit?'Evakuierung':g.story?'Gefangener':'Ausgang'):index+1)+' · '+Math.ceil(best)+' m'
  }}
}
