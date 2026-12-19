import {parseGame,type GameDefinition,type GameObject} from './game-definition.ts'

export interface GamePlan {
  title:string
  mode:'race'|'onFoot'
  seconds:number
  resource:string
  pickups:number
  enemies:number
  defeatAll:boolean
  hazards:number
  gates:number
  door:boolean
  difficulty:'easy'|'normal'|'hard'
}

export function checkPlan(input:unknown):GamePlan {
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Spielplan erwartet')
  const p=input as GamePlan
  for(const key of Object.keys(p))if(!'title mode seconds resource pickups enemies defeatAll hazards gates door difficulty'.split(' ').includes(key))
    throw Error('Unbekanntes Planfeld '+key)
  for(const key of ['title','resource'] as const)if(typeof p[key]!=='string'||!p[key].trim()||p[key].length>(key==='title'?80:24))throw Error('Ungültiger Text für '+key)
  if(!['race','onFoot'].includes(p.mode)||!['easy','normal','hard'].includes(p.difficulty))throw Error('Modus oder Schwierigkeit ungültig')
  if(typeof p.door!=='boolean'||typeof p.defeatAll!=='boolean')throw Error('door und defeatAll müssen boolesch sein')
  for(const [key,min,max] of [['seconds',1,3600],['pickups',0,10],['enemies',0,12],['hazards',0,6],['gates',0,8]] as const)
    if(!Number.isInteger(p[key])||p[key]<min||p[key]>max)throw Error(key+' muss zwischen '+min+' und '+max+' liegen')
  if(p.mode==='race'){
    if(!p.gates||p.pickups||p.enemies||p.door||p.hazards)throw Error('Autorennen unterstützen Kontrolltore und Zeitlimit')
  }else if(p.gates||!(p.pickups||p.enemies||p.door||p.hazards))throw Error('Zu Fuß bitte Sammelobjekte, Gegner, Tür oder Hindernisse wählen')
  if(p.defeatAll&&!p.enemies)throw Error('Zum Besiegen werden Gegner benötigt')
  return {...p}
}

const numbers:Record<string,number>={null:0,kein:0,keine:0,keinen:0,no:0,ein:1,eine:1,einen:1,einem:1,einer:1,one:1,a:1,zwei:2,two:2,drei:3,three:3,vier:4,four:4,fünf:5,fuenf:5,five:5,sechs:6,six:6,sieben:7,seven:7,acht:8,eight:8,neun:9,nine:9,zehn:10,ten:10,elf:11,eleven:11,zwölf:12,twelve:12,dreizehn:13,vierzehn:14,fünfzehn:15,sechzehn:16,siebzehn:17,achtzehn:18,neunzehn:19,thirteen:13,zwanzig:20,dreißig:30,sechzig:60,neunzig:90}
const count='(?:\\d+|'+Object.keys(numbers).join('|')+')'
function amount(v:string){return numbers[v]??Number(v)}

/** Local, bounded vocabulary. Agents can supply a typed plan for other phrasing. */
export function planGame(prompt:string):GamePlan {
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1000)throw Error('Spielidee mit 1 bis 1000 Zeichen erwartet')
  const text=prompt.toLowerCase().normalize('NFC')
  if(/multiplayer|mehrspieler|open world|flugsimulator|fliegendes auto|online-spiel/.test(text))throw Error('Nur Einzelspieler in der Arena verfügbar')
  if(/-\s*\d|\d[.,]\d/.test(text))throw Error('Bitte positive ganze Anzahlen und Zeiten verwenden')
  const quantity=(noun:string,fallback:number)=>{
    const re=new RegExp('\\b(ohne|without|'+count+')\\s+(?:[a-zäöüß-]+\\s+){0,1}(?:'+noun+')\\b','u')
    const m=text.match(re)
    if(m)return /ohne|without/.test(m[1])?0:amount(m[1])
    return new RegExp('\\b(?:'+noun+')\\b').test(text)?fallback:0
  }
  const time=text.match(new RegExp('\\b('+count+')\\s*(sekunden?|sek|seconds?|s|minuten?|minutes?|min)\\b'))
  const seconds=time?amount(time[1])*(time[2].startsWith('m')?60:1):90
  const race=/\brennen\b|rennspiel|rennwagen|autorenn|race\b|racing|checkpoints?|kontrolltor|\bauto\b|\bkart\b/.test(text)
  const resources=[['energiekerne?n?|energiekern|energy cores?','Energiekerne'],['kristalle?n?|kristall|crystals?','Kristalle'],['münzen?|muenzen?|coins?','Münzen'],['schlüsseln?|keys?','Schlüssel'],['sterne?n?|stern|stars?','Sterne'],['diamanten?|diamant|gems?','Diamanten']] as const
  const matches=resources.filter(([pattern])=>new RegExp('\\b(?:'+pattern+')\\b').test(text))
  if(matches.length>1)throw Error('Bitte nur eine Art von Sammelobjekt angeben')
  const items=matches[0]
  const pickups=items?quantity(items[0],3):0
  const enemies=quantity('roboter[n]?|gegner[n]?|wächter[n]?|drohnen?|feinde?n?|feind|bots?|robots?|drones?|guards?|enemies|enemy',3)
  const hazards=quantity('hindernisse?n?|hindernis|lavafelder[n]?|lavafeld|fallen|hürden?|obstacles?|traps?',/parkour|parcours|lava/.test(text)?3:2)
  const doors=quantity('tür(?:en)?|tuer(?:en)?|schalter|doors?|switch',1)
  if(doors>1)throw Error('Der Generator unterstützt eine Tür')
  const door=doors===1
  const defeatAll=enemies>0&&!/ohne .*besieg|ausweich|verfolg|flieh|entkomm|escape|avoid|chase|pursu/.test(text)
  const difficulty=/schwer|schwierig|hard/.test(text)?'hard':/leicht|einfach|easy/.test(text)?'easy':'normal'
  if(!race&&!pickups&&!door&&!enemies&&!hazards)throw Error('Keine unterstützte Aufgabe erkannt. Versuche ein Autorennen, Kristalle, einen Parcours oder Roboter.')
  const title=prompt.match(/(?:titel|namens|called)\s*["„]([^"“”]{1,80})/i)?.[1]
  return checkPlan({mode:race?'race':'onFoot',seconds,pickups,enemies,hazards,door,defeatAll,difficulty,
    gates:race?quantity('checkpoints?|kontrolltore?n?|tore?n?|tor',4):0,
    resource:items?.[1]??'Marken',
    title:title??(
      race?'Neon-Rallye':enemies&&!defeatAll?'Flucht aus Sektor 7':enemies?'Wächterprotokoll':hazards?'Glutlauf':door?'Tresor 01':'Sternenspur')})
}

export function generateGame(input:GamePlan):GameDefinition {
  const p=checkPlan(input)
  const race=p.mode==='race',hard=p.difficulty==='hard',easy=p.difficulty==='easy'
  const objects:GameObject[]=[]
  const goals:string[]=[]
  const g:GameDefinition={version:1,title:p.title,objective:'',world:'arena',seconds:p.seconds,resource:p.resource,
    player:{controller:race?'vehicle':'character',camera:race?'vehicle.chase':'third-person',health:easy?150:100},objects}
  for(const side of [-1,1])objects.push({id:side<0?'west':'east',kind:'wall',center:[side*6,.7,race?34:-34],half:[.25,.7,44]})
  if(race){
    for(let i=1;i<=p.gates;i++)objects.push({id:'gate-'+i,kind:i===p.gates?'finish':'gate',center:[0,1,7+i*64/(p.gates+1)],half:[hard?2:4,2,1.3],
      trigger:{on:'enter',points:100,requires:i>1?['gate-'+(i-1)]:[],end:i===p.gates?'win':undefined}})
    g.objective='Durchfahre '+p.gates+' Tore der Reihe nach.'
    return parseGame(g)
  }
  const spacing=Math.min(6,54/Math.max(1,p.pickups+p.hazards))
  let z=0,items=0,traps=0
  if(p.pickups)goals.push('Sammle '+p.pickups+' '+p.resource)
  if(p.hazards)goals.push('Meide die Glut')
  while(items<p.pickups||traps<p.hazards){
    z-=spacing
    if(items<p.pickups&&(traps===p.hazards||items<=traps)){
      objects.push({id:'item-'+(++items),kind:'pickup',center:[(items%2?1:-1)*1.6,.9,z],half:[1,1.5,1],trigger:{on:'enter',grant:1,points:25}})
    }else{
      objects.push({id:'lava-'+(++traps),kind:'hazard',center:[0,.05,z],half:[hard?2.3:1.55,.15,.55],trigger:{on:'enter',once:false,health:hard?-75:-40,respawn:true}})
    }
  }
  z=Math.min(z,-p.enemies*3)
  if(p.enemies){
    goals.push(p.defeatAll?'Besiege alle Wächter':'Entkomme den Wächtern')
    g.combat={clear:p.defeatAll,weapon:{range:7,damage:20,cooldownMs:340},enemies:Array.from({length:p.enemies},(_,i)=>({
      id:'drone-'+(i+1),spawn:[(i%2?1:-1)*3.6,(z-3)*(i+1)/(p.enemies+1)-1],speed:hard?3.8:easy?1.8:2.6,
      sight:14,health:hard?100:easy?40:60,range:3+i%2,damage:hard?35:15,windupMs:hard?500:850,cooldownMs:1100,reward:50
    }))}
  }
  if(p.door){
    goals.push('Öffne die Tür mit E')
    objects.push({id:'console',kind:'switch',center:[0,1,z-4],half:[2,2,1.7],trigger:{on:'use',cost:p.pickups,open:'door'}},
      {id:'door',kind:'door',center:[0,1.6,z-6],half:[5.75,1.6,.25]})
    z-=6
  }
  objects.push({id:'exit',kind:'finish',center:[0,1,z-6],half:[3,2,1],trigger:{on:'enter',requires:p.door?['console']:[],cost:p.door?0:p.pickups,end:'win',points:100}})
  g.objective=[...goals,'Erreiche das Ziel'].join(' · ')
  return parseGame(g)
}
