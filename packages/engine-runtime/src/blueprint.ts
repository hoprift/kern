import {checkExperience,experienceSchema,type Experience} from './experience.ts'
import {teamModes} from './team.ts'
const worlds=['Meadow','Copper Bend','Frostpine Pass','Marea'] as const
const features=['See','Straße','Fußweg','Hügel','Bank','Baum'] as const
const objectives=['collect','reach','rescue','return','defend','survive','clear'] as const
const difficulties=['easy','normal','hard'] as const
export interface Blueprint {
  version:1
  experience?:Experience
  progression?:boolean
  title:string
  world:typeof worlds[number]
  features:typeof features[number][]
  difficulty:typeof difficulties[number]
  seconds:number
  guards:number
  objectives:typeof objectives[number][]
  duration:number
  night:boolean
}
const properties={
  version:{type:'integer',enum:[1]},title:{type:'string',minLength:1,maxLength:60,pattern:'\\S'},
  world:{type:'string',enum:worlds},features:{type:'array',uniqueItems:true,maxItems:features.length,items:{type:'string',enum:features}},
  difficulty:{type:'string',enum:difficulties},seconds:{type:'integer',minimum:1,maximum:180},
  guards:{type:'integer',minimum:0,maximum:12},
  objectives:{type:'array',minItems:1,maxItems:14,items:{type:'string',enum:objectives}},
  duration:{type:'integer',minimum:0,maximum:120},night:{type:'boolean'}
}
export const blueprintSchema={type:'object',properties:{...properties,experience:experienceSchema,progression:{type:'boolean'}},required:Object.keys(properties),additionalProperties:false}
export const capabilities={
  schema:blueprintSchema,controller:'character',
  goals:{collect:'Ressource nehmen',reach:'Ort bestätigen',rescue:'Person befreien',return:'Zum Start zurückkehren',defend:'Lager schützen',survive:'Überleben',clear:'Alle Gegner besiegen'},
  progression:{items:['scrap','herbs','coins','tonics'],gear:['weapon','armor'],skills:['shield','power'],actions:['craft','drink','weapon','armor','buy','sell','ability']},
  rules:['Optionales progression benötigt collect und Kampffinale.','Pro collect, reach und rescue ein eigener Zielmarker, insgesamt 1 bis 12.',
    'Nach rescue und vor defend ist return erforderlich. Danach ist nur ein Finale möglich.',
    'defend, survive und clear benötigen Wachen und stehen nur am Ende. duration in Sekunden nur für defend und survive, sonst 0. night gilt für das Finale.',
    'Marea hat drei feste Ziele und keine Änderungen an der Welt.'],
  engine:{teamModes,movement:['dash','slide','climb','doubleJump'],interaction:['grab','throw','pull'],controllers:['character','vehicle'],modes:['action','trial','waves','defense','survival','stealth'],
    cameras:['top','third-person','vehicle.chase','side','isometric','first-person'],objects:['gate','pickup','switch','hazard','finish','wall','door'],
    triggers:['enter','use','exit'],conditions:['requires','anyOf','minHealth','minScore','cost'],
    actions:['grant','health','points','open','hideProp','showProp','respawn','win','lose'],
    profiles:['normal','passive','hunt','protect'],events:['on','after','kills','abilityCooldown','repeat'],effects:['score','heal','shield','power','add'],slots:['global','local','item'],
    sdk:['open','game','gameplay','restoreGameplay','prepareGame','prepareMission','prepareBlueprint','playtest','verify','loadForma'],
    systems:['physics','navigation','combat','squad','inventory','story','replay','presentation'],
    tools:['game_definition','game_generate','forma_mission','game_blueprint']},
  tests:{hz:[30,60,120],strategies:['walk','sprint'],repairs:['seconds','damage']},
  worldSource:'Forma'
}
function need(ok:unknown,reason:string):asserts ok{
  if(!ok)throw Error('Spielplan · '+reason)
}
export function inspectBlueprint(value:unknown){
  need(value&&typeof value==='object'&&!Array.isArray(value),'Objekt erwartet')
  const b=value as Blueprint
  need(Object.keys(b).every(k=>Object.hasOwn(blueprintSchema.properties,k))&&blueprintSchema.required.every(k=>Object.hasOwn(b,k)),'Felder laut Schema erforderlich')
  need(b.progression===undefined||typeof b.progression==='boolean','Fortschritt muss ein Wahrheitswert sein')
  need(b.version===1&&typeof b.title==='string'&&b.title.trim()&&b.title.length<=60,'Version oder Titel ungültig')
  need(worlds.includes(b.world)&&difficulties.includes(b.difficulty)&&typeof b.night==='boolean','Welt, Schwierigkeit oder Nacht ungültig')
  need(Array.isArray(b.features)&&b.features.length<=features.length&&new Set(b.features).size===b.features.length&&b.features.every(f=>features.includes(f)),'Unbekannte oder doppelte Forma-Vorgabe')
  for(const key of ['seconds','guards','duration'] as const){
    const range=properties[key]
    need(Number.isInteger(b[key])&&b[key]>=range.minimum&&b[key]<=range.maximum,key+' außerhalb des Bereichs')
  }
  const steps=b.objectives
  need(Array.isArray(steps)&&steps.length>0&&steps.length<=14&&Array.from(steps).every(s=>objectives.includes(s)),'Ungültige Ziele')
  const visits=steps.filter(s=>s==='collect'||s==='reach'||s==='rescue')
  const home=steps[visits.length]==='return'
  const timed=steps.at(-1)==='defend'||steps.at(-1)==='survive'
  const finale=timed||steps.at(-1)==='clear'
  need(visits.length&&visits.length<=12&&visits.every((s,i)=>s===steps[i])&&steps.length===visits.length+Number(home)+Number(finale),'Erst 1 bis 12 Ortsziele, dann optional Rückkehr und Finale')
  need(!b.progression||visits.includes('collect')&&finale,'Fortschritt benötigt Sammelziel und Kampffinale')
  need(home||!visits.includes('rescue')&&!steps.includes('defend'),'Rückkehr ins Lager fehlt')
  need(!finale||b.guards,'Finale benötigt Gegner')
  need(timed===(b.duration>0)&&(!b.night||finale),'Dauer oder Nacht passt nicht zum Finale')
  if(b.experience!==undefined)checkExperience(b.experience,[...visits.map((_,i)=>'goal-'+(i+1)),...(home?['camp']:[])])
  const markers=Math.max(visits.length,b.guards)
  need(b.world!=='Marea'||markers<=3&&!b.features.length,'Marea hat drei feste Ziele und unveränderliche Geometrie')
  const goals=b.world==='Marea'?3:markers
  const worldPrompt=b.world==='Marea'?b.world:['Welt',b.world,goals+' Zielmarker',...b.features].join(' ')
  return {blueprint:b,visits,home,finale,goals,worldPrompt,requirements:{spawn:1,goals,roles:visits,enemySpawns:b.guards,features:b.features}}
}

// Small local vocabulary for the combined camp scenario. Other generators submit JSON.
export function campBlueprint(prompt:string):Blueprint{
  need(typeof prompt==='string'&&prompt.length<=1000&&/samm|collect/i.test(prompt)&&/rett|rescue/i.test(prompt)&&/verteidig|defend/i.test(prompt),'Lageridee mit Sammeln, Rettung und Verteidigung oder strukturierten Plan angeben')
  return blueprintFromPrompt(prompt)
}

// Local fallback for common requests. The structured schema remains authoritative.
export function blueprintFromPrompt(text:string):Blueprint{
  need(typeof text==='string'&&text.length<=1000&&text.trim(),'Spielidee fehlt')
  const s=text.toLowerCase()
  const profile:Experience={}
  if(/isometr/.test(s))profile.view='isometric'
  else if(/seitenansicht|side.?scroll/.test(s))profile.view='side'
  else if(/ego.?perspektive|first.person/.test(s))profile.view='first-person'
  if(/musik|music/.test(s))profile.music=true
  if(/minimap|minikarte/.test(s))profile.map=true
  if(/parkour|kletter/.test(s))profile.movement='parkour'
  const objectives:Blueprint['objectives']=[]
  const progression=/craft|inventar|händler|handel|beute|loot|level|aufrüst|fortschritt/.test(s)
  const defense=/verteidig|defend/.test(s),survival=/überlebe\b|surviv(?:al|e)\b/.test(s),clear=/besiege|eliminier|defeat/.test(s)
  need(Number(defense)+Number(survival)+Number(clear)<=1,'Mehrere Kampfabschlüsse')
  const matches=[...s.matchAll(/(samm\w*|collect\w*|rett\w*|rescue\w*|erreiche|reach)\s*(\d+|zwei|drei|vier)?/g)]
  for(const [,verb,n] of matches){
    const count=Number(({zwei:2,drei:3,vier:4} as Record<string,number>)[n]??n??1)
    need(count>=1&&count<=12,'Anzahl der Ziele ungültig')
    for(let i=0;i<count;i++)objectives.push(/rett|rescue/.test(verb)?'rescue':/reach|erreiche/.test(verb)?'reach':'collect')
  }
  need(objectives.length||defense||survival||clear||progression,'Keine unterstützte Aufgabe erkannt')
  if(progression&&!objectives.includes('collect'))objectives.unshift('collect')
  if(!objectives.length)objectives.push('reach')
  if(defense||objectives.includes('rescue')||/zurück|return/.test(s))objectives.push('return')
  if(defense||survival||clear||progression)objectives.push(defense?'defend':clear?'clear':'survive')
  const timed=['survive','defend'].includes(objectives.at(-1)!)
  const guards=timed||clear?Number(s.match(/(\d+)\s*(?:wachen|gegner|guards)/)?.[1]??2):0
  const b:Blueprint={version:1,title:defense?'Nachtwache':clear?'Angriff':survival?'Überleben':objectives.includes('rescue')?'Rettung':'Expedition',
    world:/insel|küste|marea|island/.test(s)?'Marea':/schnee|frostpine/.test(s)?'Frostpine Pass':/wüste|copper bend/.test(s)?'Copper Bend':'Meadow',
    features:[],difficulty:/schwer|schwierig|hard/.test(s)?'hard':/leicht|easy/.test(s)?'easy':'normal',
    guards,seconds:90,duration:timed?Number(s.match(/(\d+)\s*(?:sekunden|seconds)/)?.[1]??25):0,objectives,night:!!guards&&/nacht|night/.test(s),
    ...(progression?{progression}:{}),...(Object.keys(profile).length?{experience:profile}:{})}
  return inspectBlueprint(b).blueprint
}
