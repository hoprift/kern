import type {MissionBundle} from './forma-bundle.ts'
import {planMission,type MissionPlan} from './mission-plan.ts'
import {presentationFor} from './presentation.ts'
import type {prepareMission} from './forma-mission.ts'

const digits=['null','ein','zwei','drei','vier','fünf','sechs','sieben','acht','neun','zehn','elf','zwölf']
const levels={easy:'Leicht',normal:'Normal',hard:'Schwer'}
const times={night:'Nacht',coast:'Mittag',alpine:'Morgen',dusk:'Dämmerung',storm:'Bewölkt',sunset:'Abend'}
type Result=ReturnType<typeof prepareMission>

// Apply each command to the previous plan. Never generate positions or mutate the source.
function edit(p:MissionPlan,command:string){
  if(typeof command!=='string'||!command.trim()||command.length>400)throw Error('Folgeprompt mit 1 bis 400 Zeichen erwartet')
  const title=command.match(/(?:titel|nenne|name)\s*(?:es|das spiel|auf)?\s*["„]([^"“”]{1,60})["“”]/i)
  const text=command.replace(title?.[0]??'','').normalize('NFC').toLowerCase()
    .replace(/\bein(?:e|en|em|er)?\b/g,'ein').replace(new RegExp('\\b('+digits.join('|')+')\\b','g'),w=>String(digits.indexOf(w)))
  if(/-\s*\d|\d[.,]\d/.test(text))throw Error('Bitte positive ganze Anzahlen verwenden')
  const changes:string[]=[]
  function change(label:string,a:string|number,b:string|number){
    if(a!==b)changes.push(label+' · '+a+' → '+b)
  }
  function quantity(name:string,label:string,prior:number,min:number,max:number){
    const re=new RegExp('(?:\\b(um|plus|minus|weitere|zusätzliche)\\s+)?(\\d+)\\s*(weitere|zusätzliche|mehr|weniger)?\\s*(?:'+name+')\\b(?:\\s+(mehr|weniger))?')
    const m=text.match(re)
    if(!m)return prior
    const n=Number(m[2])
    const prefix=text.slice(0,m.index).split(/[,.;]|\bund\b/).at(-1)!.trim()
    const direction=m[4]??m[3]??m[1]
    const remove=direction==='minus'||direction==='weniger'||(!direction||direction==='um')&&/reduzier|verkürz|entfern|weniger|senke/.test(prefix)
    const add=!!direction||/füg|erhöh|verlänger/.test(prefix)
    const v=/\bauf$/.test(prefix)?n:remove?prior-n:add?prior+n:n
    if(v<min||v>max)throw Error(label+' · '+min+' bis '+max+' möglich')
    change(label,prior,v)
    return v
  }
  if(title){change('Titel',p.title,title[1]);p.title=title[1]}
  if(p.protect&&/schutzzeit|verteidig|beschütz/.test(text)){
    const duration=quantity('sekunden?|s|seconds?','Schutzzeit',p.protect,1,120)
    p.seconds+=duration-p.protect
    p.protect=duration
  }else p.seconds=quantity('sekunden?|s|seconds?','Zeit in Sekunden',p.seconds,1,p.kit?.mode==='survival'?180:3600)
  const diff=/schwer|schwieriger|härter/.test(text)?'hard':/leicht|einfach/.test(text)?'easy':/normal/.test(text)?'normal':p.difficulty
  change('Schwierigkeit',levels[p.difficulty],levels[diff]);p.difficulty=diff
  const aggression=/weniger aggressiv|nicht aggressiv/.test(text)?-1:/aggressiv|schnellere? (?:wachen|gegner)|gegner schneller|wachen schneller/.test(text)?1:/passiv|ruhiger|langsamer/.test(text)?-1:p.aggression
  if(!p.guards&&aggression!==p.aggression)throw Error('Keine Wachen in dieser Mission')
  change('Gegnerverhalten',['Ruhig','Normal','Aggressiv'][p.aggression+1],['Ruhig','Normal','Aggressiv'][aggression+1])
  p.aggression=aggression
  if(p.guards)p.guards=quantity('gegner[n]?|wachen?|wächter[n]?','Wachen',p.guards,1,12)
  if(p.gates)p.gates=quantity('tore?n?|ziele?n?|checkpoints?','Kontrollpunkte',p.gates,1,12)
  if(p.escort)p.pickups=quantity('personen|gefangene[n]?|geiseln|zivilisten|begleiter','Personen',p.pickups,1,10)
  else if(p.pickups)p.pickups=quantity('sammelobjekte?|fundstücke?|gegenstände?|'+p.resource.toLowerCase(),'Sammelobjekte',p.pickups,1,10)
  if(p.gates||p.pickups){
    const ordered=/beliebig|freie.*reihenfolge/.test(text)?false:/feste.*reihenfolge|der reihe nach/.test(text)?true:p.ordered
    change('Reihenfolge',p.ordered?'Fest':'Frei',ordered?'Fest':'Frei');p.ordered=ordered
  }
  if(/wellen?\b/.test(text)){
    if(!p.kit||!['defense','waves'].includes(p.kit.mode))throw Error('Diese Mission hat keine feste Wellenzahl')
    p.kit.waves=quantity('(?:gegner)?wellen?','Wellen',p.kit.waves,1,12)
  }
  if(p.kit){
    if(p.guards&&p.kit.mode!=='stealth'){
      p.kit.ammo=quantity('schuss|munition','Munition',p.kit.ammo,0,999)
      p.kit.meds=quantity('medikits?|heilungen|heiltränke','Heilung',p.kit.meds,0,9)
      if(!p.protect)p.kit.boosts=quantity('boosts?','Boosts',p.kit.boosts,0,9)
    }
    if(/doppelsprung/.test(text)){
      const jump=!/ohne doppelsprung|entfern.*doppelsprung|deaktivier/.test(text)
      change('Doppelsprung',+p.kit.doubleJump,+jump);p.kit.doubleJump=jump
    }
  }
  const style=p.presentation
  if(/nacht|abend|dämmer|morgen|mittag|sonnenuntergang|night|sunset/.test(text)){
    const next=presentationFor(text.replace(/regen|gewitter|rain|storm/g,''))
    change('Licht',times[style.look],times[next.look])
    style.hour=next.hour;style.look=next.look
  }
  const weather=/klar|trocken|ohne (?:regen|nebel)/.test(text)?'clear':/regen|nebel|gewitter/.test(text)?presentationFor(text).weather:style.weather
  const labels={clear:'Klar',rain:'Regen',mist:'Nebel'}
  change('Wetter',labels[style.weather],labels[weather]);style.weather=weather
  if(/schulter|weite kamera|weitwinkel/.test(text)){
    const shoulder=/schulter/.test(text)
    change('Schulterkamera',+style.shoulder,+shoulder);style.shoulder=shoulder
  }
  const world:string[]=[]
  if(/\b(?:see|wasser)\b/.test(text))world.push(/ohne (?:see|wasser)|entfern.*(?:see|wasser)/.test(text)?'ohne See':'See')
  if(/straße|strasse/.test(text))world.push(/ohne stra|entfern.*stra/.test(text)?'ohne Straße':'Straße')
  if(/\b(?:bank|bänke)\b/.test(text))world.push(/entfern.*(?:bank|bänke)|ohne bank/.test(text)?'Bank entfernen':'Bank')
  for(const name of ['hügel','fußweg','sand','gras','schnee'])if(text.includes(name)){
    if(/entfern|ohne /.test(text))throw Error('Entfernen durch Forma für '+name+' nicht unterstützt')
    world.push(name[0].toUpperCase()+name.slice(1))
  }
  const markers=text.match(/(\d+)\s+zielmarker/)
  if(markers){
    p.goals=Number(markers[1])
    if(p.goals<1||p.goals>12)throw Error('1 bis 12 Zielmarker möglich')
    world.push(p.goals+' Zielmarker')
  }
  if(world.length){
    if(/behalte.*welt|welt.*(unverändert|behalten)/.test(text))throw Error('Weltänderung widerspricht dem Wunsch, die Welt zu behalten')
    if(p.place==='Marea')throw Error('Marea hat kein bearbeitbares Forma-Layout. Spielregeln und Licht bleiben änderbar.')
    changes.push('Forma · '+world.join(', '))
  }
  if(Math.max(p.pickups,p.gates,p.guards)>p.goals)throw Error('Zu wenige Zielmarker. In Forma weitere Zielmarker anfordern.')
  if(!changes.length)throw Error('Keine unterstützte Änderung erkannt oder Vorgabe bereits erfüllt')
  return {changes,worldChange:world.join(', ')}
}

export function reviseMission(idea:string,edits:string[]=[]){
  if(!Array.isArray(edits)||edits.length>32)throw Error('Maximal 32 Folgeprompts pro Versionspfad')
  const plan=planMission(idea)
  const steps=edits.map(command=>edit(plan,command))
  return {plan,steps}
}

export function compareMissions(before:Result,after:Result){
  const a=before.report,b=after.report
  const warnings:string[]=[]
  for(const runs of [b.tests,...(b.combatTests.length?[b.combatTests]:[])]){
    if(![30,60,120].every(hz=>runs.some(r=>r.hz===hz)))throw Error('Unvollständige Spielprüfung')
  }
  if(a.combatTests.length&&!b.combatTests.length)throw Error('Alternativer Sieg verloren')
  const gameplay=(result:Result)=>JSON.stringify({...result.definition,title:undefined,presentation:undefined})
  if(gameplay(before)===gameplay(after)){
    for(const [old,runs] of [[a.tests,b.tests],[a.combatTests,b.combatTests]]){
      if(old.some(r=>runs.find(t=>t.hz===r.hz)?.hash!==r.hash))throw Error('Replay trotz gleicher Spielregeln verändert')
    }
  }
  if(a.bypass&&!b.bypass)warnings.push('Bisheriger Umweg nicht mehr bestätigt')
  if(b.health<a.health)warnings.push('Restleben · '+a.health+' → '+b.health)
  if(b.spareSeconds+1<a.spareSeconds)warnings.push('Zeitreserve · '+a.spareSeconds.toFixed(1)+' → '+b.spareSeconds.toFixed(1)+' s')
  return {warnings,worldChanged:before.definition.world!==after.definition.world,
    tests:b.tests.length+b.combatTests.length,seconds:after.definition.seconds,health:b.health}
}

export async function reviseBundle(base:MissionBundle,command:string,
  updateWorld?:(prompt:string,from:string)=>Promise<MissionBundle>){
  const options=base.options
  if(options.mode!=='prompt'||!options.idea)throw Error('Eine Mission aus einem Spielprompt auswählen')
  const edits=[...(options.edits??[]),command.trim()]
  const {plan,steps}=reviseMission(options.idea,edits)
  const {worldChange,changes}=steps.at(-1)!
  let source=base
  if(worldChange){
    if(!updateWorld)throw Error('Für Weltänderungen den lokalen Forma-Worker starten')
    source=await updateWorld(worldChange,base.pin.manifestHash)
    if(source.pin.manifestHash===base.pin.manifestHash)throw Error('Forma hat die Welt nicht geändert')
  }
  const bundle:MissionBundle={pin:source.pin,files:source.files,options:{...options,edits}}
  return {bundle,plan,changes,worldChange}
}
