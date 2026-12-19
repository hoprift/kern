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
  const goods=/fundstücke|gegenstände|gegenstaende|pakete?|artefakte?|beute|reliquien|items?|parcels?/.test(text)
  const sprint=/ziellauf|wettlauf|sprint|zeitlauf|checkpoints?|kontrolltor|\btore?\b|\bziele?\b/.test(text)
  const normalized=text.replace(/fundstücke|gegenstände[n]?|gegenstaende[n]?|pakete?n?|artefakte?n?|beute|reliquien|items?|parcels?/g,'kristalle')
    .replace(/wachposten|wachen?|wächterinnen/g,'wächter')
    .replace(/ziellauf|wettlauf|zeitlauf|sprint/g,'rennen')
    .replace(/\b(ziele?|tore?)\b/g,'checkpoints')
  const avoid=/weiche.*aus|ausweich|umgeh|schleich|flieh|avoid|evade/.test(text)
  const p=planGame(avoid?normalized+' ausweichen':normalized)
  if(/ohne .*besieg/.test(text)&&p.enemies&&/\boder\b/.test(text))throw Error('Bitte eindeutige Siegbedingung wählen')
  if(p.door||p.hazards)throw Error('Für Türen oder Fallen eine eigene Forma-Objektbindung verwenden')
  if(p.mode==='race'&&!sprint)throw Error('Bitte einen Ziellauf zu Fuß angeben')
  const resource=goods?(/paket|parcel/.test(text)?'Pakete':/artefakt|reliquien/.test(text)?'Artefakte':'Fundstücke'):p.resource
  const either=!!p.enemies&&!!p.pickups&&/\b(oder|or)\b/.test(text)
  const clear=!!p.enemies&&!either&&(/besiege|besiegen|ausschalten|eliminier|defeat|kill/.test(text)&&!/ohne .*besieg/.test(text)||p.defeatAll)
  const genre=p.gates?'Ziellauf':either?'Infiltration':clear?'Angriff':p.enemies?'Flucht':'Bergung'
  const requested=Math.max(p.gates,p.pickups,p.enemies)
  if(coast&&requested>3)throw Error('Marea hat nur drei Zielmarker. Anzahl reduzieren oder in Forma eine andere Welt wählen.')
  const goals=coast?3:Math.max(p.gates,p.pickups?1+p.pickups:0,p.enemies?Math.min(12,p.enemies+1):0)
  const place=coast?'Marea':snow?'Frostpine Pass':desert?'Copper Bend':'Meadow'
  const features=text.match(/ohne (?:see|wasser|straße|strasse)|straße|strasse|fußweg|fussweg|hügel|huegel|\b(?:see|wasser|bank|baum|road|hill|lake|footpath)\b/g)??[]
  const worldPrompt=coast?place:['Welt',place,goals+' Zielmarker',...features].join(' ')
  const ordered=!/beliebig|freie[rn]? reihenfolge|any order|unordered/.test(text)
  const title=idea.match(/(?:titel|namens|called)\s*["„]([^"“”]{1,60})/i)?.[1]??place+' · '+genre
  return {title,genre,worldPrompt,place,goals,ordered,clear,either,resource,pickups:p.pickups,guards:p.enemies,
    gates:p.gates,seconds:p.seconds,difficulty:p.difficulty}
}
export type MissionPlan=ReturnType<typeof planMission>
