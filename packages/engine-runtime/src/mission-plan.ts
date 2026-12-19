import {inspectBlueprint} from './blueprint.ts'
import {presentationFor} from './presentation.ts'
import type {Kit} from './game-definition.ts'
import {planGame} from './game-plan.ts'

// A bounded, local planner. Only the world request is sent to Forma.
export function planMission(idea:string){
  if(typeof idea!=='string'||!idea.trim()||idea.length>1000)throw Error('Spielidee mit 1 bis 1000 Zeichen erwartet')
  const text=idea.normalize('NFC').toLowerCase()
  if(/autorenn|rennwagen|fahrrad|fahrzeug|kart\b|\bauto\b|racing|motorrad/.test(text))throw Error('Forma-Missionen unterstützen derzeit Figuren zu Fuß')
  const coast=/marea|mediterran|küste|kueste|hafen|coast|harbou?r/.test(text)
  const snow=/frostpine|bergpass|schnee|snow|alpin/.test(text)
  const desert=/copper bend|wüst|wuest|oase|desert|oasis/.test(text)
  if(Number(coast)+Number(snow)+Number(desert)>1)throw Error('Bitte eine Umgebung wählen')
  const waveWords=['null','eine','zwei','drei','vier','fünf','sechs','sieben','acht','neun','zehn','elf','zwölf']
  const match=text.match(/\b(\d+|eine|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)\s+(?:gegner)?(?:wellen?|waves?)\b/)
  const count=match?Number(match[1])||waveWords.indexOf(match[1]):3
  if(count<1||count>12)throw Error('1 bis 12 Wellen möglich')
  const escort=/eskort|evaku|begleit|folgen|in sicherheit|zum ausgang/.test(text)&&/gefangen|geisel|zivilist|begleiter/.test(text)
  const rescue=!escort&&/befrei|rette/.test(text)&&/gefangen|geisel/.test(text)
  const keyMatch=text.match(/(\d+|einen|ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn)\s+schlüssel/)
  const duration=text.match(/(\d+|eine|zwei|drei|vier|fünf|zehn)\s+(minuten?|sekunden?)/)
  const amount=(v:string)=>/^ein/.test(v)?1:/^\d+$/.test(v)?Number(v):waveWords.indexOf(v)
  const party=text.match(/(\d+|eine[nr]?|ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)\s+(?:gefangen|geisel|zivilist|begleiter)/)
  const people=party?amount(party[1]):3
  if(escort&&(people<1||people>10))throw Error('Eine Eskorte benötigt 1 bis 10 Personen')
  const keys=keyMatch?amount(keyMatch[1]):3
  const protect=rescue?(duration?amount(duration[1])*(duration[2].startsWith('min')?60:1):30):0
  if(rescue&&(keys<1||keys>10||protect<1||protect>120))throw Error('Rettung benötigt 1 bis 10 Schlüssel und 1 bis 120 Sekunden Schutzzeit')
  const wave=/wellen?|waves?/.test(text)
  const defense=!escort&&!rescue&&/verteidig|defen[cs]|beschütze/.test(text)
  const survival=/survival|überleb|ueberleb/.test(text)
  const stealth=/stealth|schleich|unentdeckt/.test(text)
  const trial=/parkour|parcours|zeitrennen|zeitfahren|time trial/.test(text)
  const hold=wave||defense||survival
  if(Number(hold)+Number(stealth)+Number(trial)>1)throw Error('Bitte einen Spielmodus auswählen')
  const mode:Kit['mode']=defense?'defense':wave?'waves':survival?'survival':stealth?'stealth':trial?'trial':'action'
  const waves=defense||wave?count:1
  const active=mode!=='action'||/ausdauer|doppelsprung|double jump|rolle|munition|nachlad|nahkampf|fernkampf|heilung|medikit|boost|waffen/.test(text)
  const goods=/dokumente?|fundstücke|gegenstände|gegenstaende|pakete?|artefakte?|beute|reliquien|items?|parcels?/.test(text)
  const sprint=trial||/ziellauf|wettlauf|sprint|zeitlauf|checkpoints?|kontrolltor|\btore?\b|\bziele?\b/.test(text)
  let normalized=text.replace(/parkour|parcours|zeitrennen|zeitfahren|time trial/g,'rennen')
    .replace(/gegnerwellen?/g,'wellen').replace(/dokumente?n?|fundstücke[n]?|gegenstände[n]?|gegenstaende[n]?|pakete?n?|artefakte?n?|beute|reliquien|items?|parcels?/g,'kristalle')
    .replace(/wachposten|wachen?|wächterinnen/g,'wächter')
    .replace(/ziellauf|wettlauf|zeitlauf|sprint/g,'rennen')
    .replace(/\b(ziele?n?|tore?n?)\b/g,'checkpoints')
  if((hold||stealth)&&!/wächter|gegner|roboter|drohne|guards?|bots?|enemies|enemy/.test(normalized))normalized+=' zwei wächter'
  const avoid=stealth||/weiche.*aus|ausweich|umgeh|schleich|flieh|avoid|evade/.test(text)
  if((rescue||escort)&&(hold||stealth||trial))throw Error('Rettung hat einen eigenen Missionsablauf')
  const p=planGame(escort?'Sammle '+people+' Kristalle und weiche zwei Wächtern aus':rescue?'Sammle '+keys+' Kristalle und weiche zwei Wächtern aus':avoid?normalized+' ausweichen':normalized)
  if(mode==='survival'&&p.seconds>180)throw Error('Überleben unterstützt höchstens 180 Sekunden')
  if(/ohne .*besieg/.test(text)&&p.enemies&&/\boder\b/.test(text))throw Error('Bitte eindeutige Siegbedingung wählen')
  if(p.door||p.hazards)throw Error('Für Türen oder Fallen eine eigene Forma-Objektbindung verwenden')
  if(p.mode==='race'&&!sprint)throw Error('Bitte einen Ziellauf zu Fuß angeben')
  if((hold||stealth)&&(!p.enemies||hold&&p.pickups))throw Error('Wellen und Überleben benötigen Gegner ohne Sammelauftrag. Schleichen benötigt Wachen.')
  const resource=escort?'Personen':rescue?'Schlüssel':/dokument/.test(text)?'Dokumente':goods?(/paket|parcel/.test(text)?'Pakete':/artefakt|reliquien/.test(text)?'Artefakte':'Fundstücke'):p.resource
  const either=!escort&&!rescue&&!stealth&&!!p.enemies&&!!p.pickups&&/\b(oder|or)\b/.test(text)
  const clear=!escort&&!rescue&&!stealth&&!!p.enemies&&!either&&(/besiege|besiegen|ausschalten|eliminier|defeat|kill/.test(text)&&!/ohne .*besieg/.test(text)||p.defeatAll)
  const genre=escort?'Eskorte':rescue?'Rettung':defense?'Verteidigung':wave?'Wellenkampf':survival?'Überleben':stealth?'Schleichen':trial?'Zeitrennen':p.gates?'Ziellauf':either?'Infiltration':clear?'Angriff':p.enemies?'Flucht':'Bergung'
  const requested=Math.max(p.gates,p.pickups,p.enemies)
  if(coast&&requested>3)throw Error('Marea hat nur drei Zielmarker. Anzahl reduzieren oder in Forma eine andere Welt wählen.')
  const goals=coast?3:Math.max(p.gates,p.pickups?1+p.pickups:0,p.enemies?Math.min(12,p.enemies+1):0)
  const place=coast?'Marea':snow?'Frostpine Pass':desert?'Copper Bend':'Meadow'
  const features=text.match(/ohne (?:see|wasser|straße|strasse)|straße|strasse|fußweg|fussweg|hügel|huegel|\b(?:see|wasser|bank|baum|road|hill|lake|footpath)\b/g)??[]
  const worldPrompt=coast?place:['Welt',place,goals+' Zielmarker',...features].join(' ')
  const ordered=!/beliebig|freie[rn]? reihenfolge|any order|unordered/.test(text)
  const title=idea.match(/(?:titel|namens|called)\s*["„]([^"“”]{1,60})/i)?.[1]??place+' · '+genre
  const limited=/begrenzt|knapp|limited/.test(text)
  const kit:Kit|undefined=escort?{mode:'action',waves:1,ammo:90,meds:2,boosts:1,doubleJump:false}:rescue?{mode:'action',waves:1,ammo:360,meds:2,boosts:0,doubleJump:false}:active?{mode,waves,ammo:stealth||trial?0:limited?Math.max(6,p.enemies*waves*3):Math.max(24,p.enemies*waves*6),
    meds:stealth||trial?0:2,boosts:stealth||trial?0:1,doubleJump:trial||/doppelsprung|double jump/.test(text)}:undefined
  return {escort,protect,aggression:0,presentation:presentationFor(text,mode,!!p.enemies),kit,hold,title,genre,worldPrompt,place,goals,ordered,clear,either,resource,pickups:p.pickups,guards:p.enemies,
    gates:p.gates,seconds:rescue?protect+60:p.seconds,difficulty:p.difficulty}
}
export type MissionPlan=ReturnType<typeof planMission>&{composition?:ReturnType<typeof inspectBlueprint>}

export function planBlueprint(value:unknown):MissionPlan{
  const composition=inspectBlueprint(value)
  const {blueprint:b,worldPrompt,goals,visits}=composition
  return {composition,worldPrompt,goals,place:b.world,title:b.title,genre:'Missionsfolge',difficulty:b.difficulty,
    seconds:b.seconds,guards:b.guards,pickups:visits.length,resource:'Vorräte',ordered:true,
    escort:false,protect:0,aggression:0,hold:false,clear:false,either:false,gates:0,
    presentation:presentationFor(b.world,'action',!!b.guards),
    kit:{mode:'action',waves:1,ammo:360,meds:2,boosts:0,doubleJump:false}}
}
