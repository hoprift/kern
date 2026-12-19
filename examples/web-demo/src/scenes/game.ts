import {bindZones} from '../../../../packages/engine-runtime/src/experience.ts'
import {companions} from './game-npcs.ts'
import {npcBuffer,npcStatus} from '../../../../packages/engine-runtime/src/npcs.ts'
import {ABILITY,PROGRESSION_ACTION,storyStatus} from '../../../../packages/engine-runtime/src/story.ts'
import {gameFeel} from './game-feel.ts'
import {GroundQueries} from '../../../../packages/engine-runtime/src/forma/ground.ts'
import {palettes,presentationFor} from '../../../../packages/engine-runtime/src/presentation.ts'
import {Group,Vector3,Mesh,SphereGeometry,MeshBasicMaterial,DoubleSide,RingGeometry} from 'three'
import {buildGame,installGame,USE,ATTACK,combatStatus,KIT_ACTION,kitStatus} from '../../../../packages/engine-runtime/src/game.ts'
import {gameObjects,parseGame,type GameDefinition} from '../../../../packages/engine-runtime/src/game-definition.ts'
import {examples} from '../../../../packages/engine-runtime/src/game-examples.ts'
import {cameraRelativeInput,readCharacter,CHARACTER_ACTION} from '../../../../packages/engine-runtime/src/character.ts'
import {worldKey} from '../../../../packages/engine-runtime/src/forma/profile.ts'
import {formaTrackLayout} from '../../../../packages/engine-runtime/src/forma/track.ts'
import config from '../../forma.config.json'
import {button,el,section,selectInput} from '../ui.ts'
import {loadMap} from './forma.ts'
import {CarModel} from './racing.ts'
import {Figure,loadMannequin,MannequinAvatar,type Avatar} from './character.ts'
import type {SceneDefinition,SceneContext} from './types.ts'
import {arenaFloor,gameObject} from './game-objects.ts'
import {encounter} from './game-combat.ts'
import {promptPanel} from './game-prompt.ts'
import {missionPanel,missionBrief,missionProps,missionGuide,loadMission,hasMission} from './forma-mission.ts'
import './game.css'

let selected=examples.vault

async function loadWorld(ctx:SceneContext,g:GameDefinition) {
  if(g.world==='arena') return
  const map=config.maps.find(m=>worldKey(m)===g.world)
  if(!map&&!hasMission(g.world))throw Error('Zuerst das zugehörige Forma-Paket laden')
  const loaded=map?(await loadMap(ctx,map.id)).loaded:await loadMission(ctx)
  try {
    const layout=formaTrackLayout(loaded.conversion,loaded.world.markers,'spawn',loaded.profile?.terrain??loaded.world.terrain,undefined,loaded.profile)
    return {layout,revision:g.world,world:loaded.world}
  } catch(e) {loaded.world.dispose();throw e}
}

function picker(ctx:SceneContext,g:GameDefinition) {
  const active=Object.entries(examples).find(([,v])=>v===g)?.[0]
  const choices:[string,string][]=Object.entries(examples).map(([id,v])=>[id,v.title])
  if(!active) choices.push(['custom',g.title])
  const menu=selectInput(choices,active??'custom',id=>{selected=examples[id]??g;ctx.rebuild()})
  menu.id='game-list'
  const note=el('p')
  const file=el('input',{type:'file',accept:'.json',hidden:true,id:'game-file'})
  file.onchange=async()=>{
    try {
      const f=file.files?.[0]
      if(!f) return
      if(f.size>131072) throw Error('Maximal 128 KiB')
      const data=JSON.parse(await f.text())
      const next=parseGame(data?.kind==='games'?data.data:data?.definition??data)
      if(next.world!=='arena'&&!hasMission(next.world)&&!config.maps.some(m=>worldKey(m)===next.world)) throw Error('Weltrevision nicht vorhanden')
      if(ctx.signal.aborted||file.disabled) return
      selected=next
      ctx.rebuild()
    } catch(e) {note.textContent=(e as Error).message}
    finally {file.value=''}
  }
  const save=button('JSON speichern',()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(g,null,2)],{type:'application/json'}))
    el('a',{href:url,download:'kern-game.json'}).click()
    URL.revokeObjectURL(url)
  })
  ctx.settings.append(missionPanel(ctx,g,next=>{selected=next;ctx.rebuild()}))
  ctx.settings.append(promptPanel(ctx,g,next=>{selected=next;ctx.rebuild()}))
  ctx.settings.append(section('Spieldefinition',menu,el('p',{},g.objective),
    el('p',{},'Play oder P zum Starten · WASD bewegen · Leertaste springen oder bremsen · E benutzen · R Neustart'+
      (g.combat?' · '+ctx.atmosphere.cfg.keys.attack.replace('Key','')+' zum Angreifen halten':'')),
    button('JSON laden',()=>file.click()),save,file,note))
}

export const gameScene:SceneDefinition={
  id:'game',label:'Spiele · Definitionen',
  async create(ctx) {
    const g=ctx.playback?.game??selected
    selected=g
    picker(ctx,g)
    const vehicle=g.player.controller==='vehicle'
    const model=vehicle?null:await loadMannequin(ctx)
    const people=await Promise.all((g.squad?.people??[]).map(()=>loadMannequin(ctx)))
    const source=await loadWorld(ctx,g)
    const layout=source?.layout
    const {viewport:v}=ctx
    const style=g.presentation??(layout?presentationFor(g.title,g.kit?.mode,!!g.combat):undefined)
    const nightStyle=presentationFor('Nacht','action',true)
    ctx.atmosphere.presentation=style
    const profile=g.experience
    const camera=profile?.view??(style?.shoulder&&g.player.camera==='third-person'?'third-person.shoulder':g.player.camera)
    const built=(()=>{try{return buildGame(ctx.runtime,g,ctx.tickRate,layout)}
      catch(e){source?.world.dispose();throw e}})()
    const {engine}=built,raw=engine.raw
    let actor=built.characterId??built.vehicleId
    const car=vehicle?new CarModel():undefined
    const figure:Avatar|undefined=vehicle?undefined:model?new MannequinAvatar(model,ctx,engine):new Figure()
    const pivot=g.kit?new Group():undefined
    const hero=car?.root??(pivot?new Group():figure!.root)
    if(pivot&&figure){
      hero.add(pivot)
      pivot.position.y=.6
      pivot.add(figure.root)
      figure.root.position.y=-.6
    }
    const target=car?.target??{position:hero.position,quaternion:hero.quaternion,height:1.55}
    const stage=new Group()
    v.root.add(stage,hero)
    const group=companions(stage,people),npcPacket=npcBuffer(g)
    if(layout) v.frame(layout.halfExtent)
    else {v.setGround(80,{grid:false,color:0x142434});arenaFloor(stage,vehicle)}
    const objects=gameObjects(g,layout)
    const zone=bindZones(profile??{},objects)
    let selectedView:string=camera
    const rules=objects.filter(o=>o.trigger)
    const feel=figure?gameFeel(ctx,stage,hero,model,raw.tick_rate):undefined
    const ground=layout?.profile?new GroundQueries(layout.profile,()=>raw):undefined
    let sampleAt=0
    const updateProps=source?missionProps(source.world,g):undefined
    const brief=missionBrief(g)
    const hold=g.kit&&['defense','waves','survival'].includes(g.kit.mode)
    const guide=layout&&!hold?missionGuide(ctx,g,hero,rules.map(o=>o.center)):undefined
    const shapes=(layout?[]:objects).map(o=>{
      const shape=gameObject(o,g.resource)
      stage.add(shape.root)
      const bit=rules.indexOf(o)
      const door=rules.findIndex(a=>a.trigger?.open===o.id)
      return {...shape,bit,door}
    })
    const rescue=g.story?.stages.some(s=>s.profile==='protect')?rules.find(o=>o.id==='deliver'):undefined
    const captive=rescue?new Figure():undefined
    const shield=new Group()
    if(captive&&rescue){
      const dome=new Mesh(new SphereGeometry(2.2,32,16,0,Math.PI*2,0,Math.PI/2),
        new MeshBasicMaterial({color:0x42ebff,transparent:true,opacity:.16,side:DoubleSide,depthWrite:false}))
      const edge=new Mesh(new RingGeometry(2.14,2.2,64),new MeshBasicMaterial({color:0x5fffea,side:DoubleSide}))
      edge.rotation.x=-Math.PI/2
      edge.position.y=.045
      shield.add(dome,edge)
      shield.position.fromArray(rescue.center)
      shield.visible=false
      stage.add(shield)
      captive.root.position.fromArray(rescue.center)
      stage.add(captive.root)
    }
    const base=captive?captive.root.position.clone().add(new Vector3(0,1,0)):g.kit?.mode==='defense'?new Vector3().fromArray(layout?.markers?.find(m=>m.kind==='spawn')?.position??g.player.spawn??[0,0,0]).add(new Vector3(0,.6,0)):undefined
    const combat=g.combat?encounter(stage,g.combat,hero,v.camera,raw.tick_rate,!layout,base):undefined
    const packet=new Float32Array(2+(g.combat?.enemies.length??0)*7)
    const hint=el('strong'),score=el('span'),time=el('span'),health=el('span')
    const vitality=el('meter',{min:0,max:g.player.health,value:g.player.health})
    const hud=el('div',{className:'game-panel'},el('b',{},g.title),health,vitality,score,time,hint)
    document.getElementById('viewport')!.append(hud)
    const flowPacket=new Uint32Array(23)
    const progress=el('div',{className:'story-progress'})
    if(g.story||g.squad?.exit)hud.prepend(progress)
    const kitPacket=new Uint32Array(16)
    const headline=el('b'),meter=el('meter',{min:0,max:100}),items=el('span'),weapon=el('strong')
    const panel=el('aside',{className:'kit-panel',hidden:true},headline,meter,weapon,items)
    if(style)for(const box of [hud,panel]){
      box.style.setProperty('--tone',palettes[style.look].accent)
      box.dataset.look=style.look
    }
    if(g.kit)document.getElementById('viewport')!.append(panel)
    const bagTitle=el('b'),bagItems=el('strong'),gear=el('span'),skills=el('span'),shop=el('span')
    const bagPanel=el('aside',{className:'kit-panel inventory-panel',hidden:true},bagTitle,bagItems,gear,skills,shop)
    const economy=g.story?.progression
    if(economy){
      document.getElementById('viewport')!.append(bagPanel)
      shop.textContent='5   Kraut kaufen · '+economy.price+' Münzen\n6   Metall verkaufen · 1 Münze'
    }
    const radar=el('canvas',{className:'game-radar',width:240,height:240})
    const brush=profile?.map?radar.getContext('2d'):null
    if(brush)document.getElementById('viewport')!.append(radar)
    if(profile?.theme)for(const box of [hud,panel,bagPanel])box.style.setProperty('--tone',{ice:'#85ccff',ember:'#ffaf72',classic:'#6cead2'}[profile.theme])
    const dir=new Vector3()
    const state=new Uint32Array(9)
    let last=0,displayed=-1
    function position() {
      const s=engine.syncTransforms(),i=s.ids.indexOf(actor)*s.stride
      hero.position.fromArray(s.data,i)
      hero.quaternion.fromArray(s.data,i+3)
    }
    function alignCamera() {
      if(vehicle) {v.rig.resetChase();return}
      v.setCameraMode('orbit')
      const yaw=layout?.spawn.yaw??Math.PI
      v.camera.position.copy(hero.position).add(new Vector3(-Math.sin(yaw)*5,2.8,-Math.cos(yaw)*5))
      v.controls.target.copy(hero.position).y+=1.3
      v.camera.lookAt(v.controls.target)
      v.setCameraMode(camera,target)
    }
    position()
    alignCamera()
    return {
      engine,source,preferredCamera:camera,
      replayMeta:()=>({format:'engine-replay',version:1,scene:'game',game:g,world:source?.revision,tickRate:raw.tick_rate}),
      cameraEntity:()=>actor,cameraTarget:()=>target,
      pick:()=>0,
      reset(){sampleAt=0;feel?.reset();raw.reset();actor=installGame(engine,g,layout);last=0;displayed=-1;position();alignCamera()},
      input(s) {
        const use=s.keys?.use?USE:0
        if(car) return {...s,actions:s.actions|use}
        v.camera.getWorldDirection(dir)
        const [x,y]=cameraRelativeInput(s.x,s.y,Math.atan2(dir.x,dir.z))
        const extra=g.kit&&s.keys?((s.keys.roll?KIT_ACTION.roll:0)|(s.keys.swap?KIT_ACTION.swap:0)|
          (s.keys.reload?KIT_ACTION.reload:0)|(s.keys.heal?KIT_ACTION.heal:0)|(s.keys.boost?(g.story?ABILITY:KIT_ACTION.boost):0)|
          (s.keys.crouch?CHARACTER_ACTION.crouch:0)):0
        const inventory=economy?(s.inventory??0)*PROGRESSION_ACTION.craft:0
        const traversal=profile?.movement==='parkour'?256|(s.y>0?512:0):0
        return {x,y,actions:traversal|inventory|extra|use|(s.keys?.attack?ATTACK:0)|CHARACTER_ACTION.directional|CHARACTER_ACTION.variableJump|
          (s.keys?.space?CHARACTER_ACTION.jump:0)|(s.keys?.shift?CHARACTER_ACTION.run:0)}
      },
      transfer:()=>engine.syncTransforms(),
      apply(s){
        const i=s.ids.indexOf(actor)*s.stride
        hero.position.fromArray(s.data,i)
        hero.quaternion.fromArray(s.data,i+3)
      },
      frame(){
        raw.game_state(state)
        const [result,tick,hp,points,amount,fired,,usable]=state
        const elapsed=tick/raw.tick_rate,dt=Math.max(0,elapsed-last)
        last=elapsed
        for(const shape of shapes)shape.draw(elapsed,shape.bit>=0&&!!(fired&(1<<shape.bit)),shape.door>=0&&!!(fired&(1<<shape.door)))
        const fight=combat&&raw.combat_state(packet)?combatStatus(packet,g):null
        const kit=g.kit&&raw.kit_state(kitPacket)?kitStatus(kitPacket):null
        const st=figure?readCharacter(raw,actor):null
        const animationDt=feel?.update(state,fight,kit,st)??dt
        if(kit&&pivot)pivot.rotation.x=kit.roll?Math.PI*2*(1-kit.roll/Math.max(1,Math.floor(raw.tick_rate*.4))):0
        if(figure&&st){
          const p=hero.position
          if(ground&&(tick>=sampleAt||tick===0&&displayed!==0||tick<displayed||st.landed&&tick!==displayed)){
            ctx.atmosphere.surface=ground.feedback(p.x,p.y,p.z)
            sampleAt=tick+Math.ceil(raw.tick_rate/8)
          }
          if(tick!==displayed)ctx.atmosphere.walker(p,st.speed,st.grounded)
          figure.update(st,animationDt,!!kit?.roll)
          feel?.pose()
        }
        if(car&&raw.vehicle_telemetry(actor)) {
          const t=new Float32Array(ctx.runtime.memory.buffer,raw.telemetry_ptr(),9)
          car.update(t[1],t[3],dt)
          car.follow(t[1],t[2],t[5],elapsed)
        }
        source?.world.update?.(v.camera)
        const flow=g.story&&raw.story_state(flowPacket)?storyStatus(flowPacket,g.story):null
        if(profile){
          const p=hero.position,area=zone(p.x,p.y,p.z)
          const view=area?.view??camera
          if(view!==selectedView){v.setCameraMode(view,target);selectedView=view}
          if(figure)hero.visible=v.cameraMode!=='first-person'
          if(profile.music)ctx.atmosphere.sound?.music(raw.sim_time,!!fight&&flow?.profile!=='passive',result?0:area?.volume??1,!!area?.echo)
          if(brush){
            radar.hidden=!tick||!!result
            brush.clearRect(0,0,240,240)
            brush.fillStyle='#ceeaff'
            brush.font='bold 22px system-ui'
            brush.fillText('N',112,28)
            for(const [i,o] of rules.entries()){
              if(state[5]&(1<<i))continue
              const dx=o.center[0]-p.x,dz=o.center[2]-p.z,k=Math.min(5,89/Math.max(.1,Math.hypot(dx,dz)))
              brush.fillStyle=o.kind==='finish'?'#ffcd77':'#a4f5ea'
              brush.fillRect(114+dx*k,114+dz*k,12,12)
            }
            brush.fillStyle='#fff'
            brush.beginPath();brush.arc(120,120,8,0,Math.PI*2);brush.fill()
          }
        }
        if(flow?.inventory&&economy){
          const bag=flow.inventory
          bagPanel.hidden=!tick||!!result
          bagTitle.textContent='Stufe '+bag.level+'   ·   '+bag.xp+' EP'+(bag.level<10?' / '+bag.level*economy.levelXp:'')
          bagItems.textContent=bag.scrap+' Metall   ·   '+bag.herbs+' Kräuter   ·   '+bag.coins+' Münzen'
          const cost=(n:number)=>n===3?'Max':(n+2)+' Metall · Stufe '+(n+2)
          gear.textContent='1   Trank brauen · 1 Metall + 1 Kraut\n2   Trank nutzen  ×'+bag.tonics+' · +35 LP\n3   Waffe '+bag.weapon+'   /   '+cost(bag.weapon)+'\n4   Rüstung '+bag.armor+'   /   '+cost(bag.armor)
          skills.textContent=bag.level<2?'Schild ab Stufe 2':(bag.level<3?'B   Schild · Stärke ab Stufe 3':'B   Schild + Stärke')+(flow.cooldown?' · '+Math.ceil(flow.cooldown/raw.tick_rate)+' s':' · bereit')
        }
        if(captive){
          shield.visible=!!flow?.shield&&!result
          captive.root.rotation.y=Math.atan2(hero.position.x-captive.root.position.x,hero.position.z-captive.root.position.z)
          captive.update({grounded:true,speed:0,height:flow?.profile==='protect'?1.8:1.3},dt)
        }
        const party=npcPacket&&raw.npc_state(npcPacket)?npcStatus(g,npcPacket):null
        if(party)group.draw(party,dt)
        if(fight)combat!(fight,elapsed,kit?.wave,kit?.melee,flow?.profile==='passive',party?.guards)
        updateProps?.(fired)
        guide?.draw(fired,!!result,amount,points,fight?.enemies)
        if(displayed===tick) return
        displayed=tick
        brief?.draw(tick,result,points,elapsed,hp)
        hud.hidden=!!brief&&(!tick||!!result)
        hud.dataset.phase=String(result)
        if(g.kit&&kit){
          panel.hidden=!tick||!!result
          const stealth=g.kit.mode==='stealth'
          panel.dataset.danger=String(stealth&&kit.alert>50||kit.base<40)
          const wave='Welle '+kit.wave+(g.kit.mode==='survival'?'':' / '+g.kit.waves)
          headline.textContent=stealth?'Entdeckung  ·  '+kit.alert+' %':hold?wave+(g.kit.mode==='defense'?'  ·  Basis '+kit.base+' %':''):'Ausdauer  ·  '+kit.stamina+' %'
          meter.value=stealth?kit.alert:kit.stamina
          weapon.textContent=stealth?'C  ·  Schleichen':!fight?(!g.kit.doubleJump?'Ausweichrolle':kit.jumpSpent?'Doppelsprung verbraucht':'Doppelsprung bereit'):kit.melee?
            (kit.kills?'Schwerer Schlag freigeschaltet':'Nahkampf'):kit.loading?'Nachladen  ·  '+(kit.loading/raw.tick_rate).toFixed(1)+' s':'Fernkampf  ·  '+kit.magazine+' / '+kit.reserve
          items.textContent=stealth?'Keinen Alarm auslösen':fight?'H  Heilung ×'+kit.meds+'    B  '+(kit.boost?'Schaden ×2 · '+Math.ceil(kit.boost/raw.tick_rate)+' s':'Boost ×'+kit.boosts):
            'Shift  Sprint   ·   Q  Rolle'
        }
        vitality.value=hp
        hud.dataset.low=String(hp<=g.player.health*.3)
        health.textContent='♥ '+hp+' / '+g.player.health
        score.textContent=points+' Punkte'+(rules.some(o=>o.trigger?.grant)?'   ·   '+amount+' '+g.resource:'')
        if(fight&&flow?.profile!=='passive'&&g.kit?.mode!=='stealth') {
          const left=fight.enemies.filter(e=>e.health).length
          score.textContent+=' · '+left+' Gegner · '+(fight.reload?(fight.reload/raw.tick_rate).toFixed(1)+' s':ctx.atmosphere.cfg.keys.attack.replace('Key','')+' bereit')
        }
        time.textContent=Math.max(0,g.seconds-elapsed).toFixed(1)+' s'
        const ending=rules[state[8]-1]?.id
        const active=rules.find((_,i)=>usable&(1<<i))
        hint.textContent=brief&&active?(active.kind==='pickup'?'E · '+g.resource+' einsammeln':'E · Mission abschließen'):result===1&&layout&&fight?(ending==='escape'?'Mit Schlüsseln entkommen':'Alle Wachen besiegt')+' · R Neustart':result?['','Gewonnen','Verloren','Zeit abgelaufen'][result]+' · R Neustart':
          usable?'E · Benutzen':fight?.enemies.some(e=>e.mode==='windup')?'Angriff! Ausweichen oder Deckung suchen':
          fight&&g.combat?.clear&&fight.enemies.every(e=>!e.health)?'Ziel freigeschaltet · '+g.objective:g.objective
        if(party&&g.squad?.exit){
          const n=party.people.length,joined=party.people.filter(p=>p.faction==='ally').length
          const safe=party.people.filter(p=>p.mode==='safe').length
          const alarm=party.guards.some(a=>a.cue!=='none')
          const fleeing=party.people.some(p=>p.mode==='flee'||p.mode==='cover')
          progress.textContent='Befreit  '+joined+' / '+n+'    ·    Evakuiert  '+safe+' / '+n
          headline.textContent=alarm?'Wachen alarmiert':fleeing?'Gruppe sucht Schutz':'Eskorte  ·  '+(joined-safe)+' folgen'
          panel.dataset.danger=String(alarm||fleeing)
          score.textContent=points+' Punkte  ·  Gruppe '+Math.min(...party.people.map(p=>p.health))+' Leben'
          if(!result)hint.textContent=active?(active.id===g.squad.exit?'E  ·  Evakuieren':'E  ·  Person befreien'):
            fleeing?'Sichere den Weg für die Gruppe':joined<n?'Erreiche die nächste Person':safe===n?'E  ·  Evakuieren':(state[6]&(1<<rules.findIndex(o=>o.id===g.squad!.exit)))?'Warte auf die Gruppe':'Führe die Gruppe zum Start zurück'
        }
        if(g.story&&flow){
          progress.textContent='Auftrag '+(flow.stage+1)+' / '+g.story.stages.length+'    ·    '+flow.title
          const stageInfo=g.story.stages[flow.stage]
          ctx.atmosphere.presentation=stageInfo.night?nightStyle:style
          if(!rescue&&kit){
            const duration=stageInfo.rules.find(r=>r.end==='win')?.after
            const left=duration?Math.max(0,duration-Math.floor(flow.elapsed/raw.tick_rate)):0
            if(flow.profile==='protect'){
              headline.textContent='Lager  ·  '+kit.base+' %'
              meter.value=kit.base
            }
            items.textContent=[flow.shield?'Vorräte · Schild aktiv':'',flow.power?'Team · Schaden ×2':'','H  Heilung ×'+kit.meds].filter(Boolean).join('   ')
            if(!result)hint.textContent=duration?flow.title+' · '+left+' s · F Angriff':(active?'E  ·  ':'')+flow.title
          }
          if(rescue&&kit){
            const sec=(ticks:number)=>Math.ceil(ticks/raw.tick_rate)
            const duration=g.story.stages[flow.stage].rules.find(r=>r.end==='win')?.after??0
            const protect=flow.profile==='protect'
            headline.textContent=protect?'Schutzperson  ·  '+kit.base+' %':'Schlüssel  ·  '+flow.values.keys+' / '+g.story.slots[0].max
            meter.value=protect?kit.base:flow.values.keys/g.story.slots[0].max*100
            items.textContent=protect?(flow.shield?'Schild aktiv  ·  '+sec(flow.shield)+' s':flow.cooldown?'Schild lädt  ·  '+sec(flow.cooldown)+' s':'B  Schild  ×'+flow.values.charges):'Shift  Sprint   ·   Q  Rolle'
            if(!protect)weapon.textContent='E  ·  Interagieren'
            else if(flow.power)weapon.textContent+='  ·  ×2'
            if(!result)hint.textContent=protect?'Noch '+(duration-Math.floor(flow.elapsed/raw.tick_rate))+' s schützen   ·   F  Angriff':active?(active.kind==='pickup'?'E  ·  Schlüssel nehmen':'E  ·  Gefangenen befreien'):flow.title
          }
        }
      },
      prepareView(){feel?.project()},
      dispose(){radar.remove();if(profile?.music)ctx.atmosphere.sound?.music(0,false,0,false);group.dispose();feel?.dispose();panel.remove();bagPanel.remove();brief?.dispose();guide?.dispose();hud.remove();figure?.dispose?.();source?.world.dispose();engine.dispose()},
    }
  },
}
