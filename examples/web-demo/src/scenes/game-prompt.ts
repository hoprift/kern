import type {GameDefinition} from '../../../../packages/engine-runtime/src/game-definition.ts'
import {planGame} from '../../../../packages/engine-runtime/src/game-plan.ts'
import {playtest,prepareGame,type GameReport} from '../../../../packages/engine-runtime/src/game-playtest.ts'
import {button,el,section} from '../ui.ts'
import type {SceneContext} from './types.ts'

let draft='Sammle drei Energiekerne und entkomme fünf Robotern in 90 Sekunden.'
let latest:GameReport|undefined
function summary(report:GameReport){
  const last=report.attempts.at(-1)!
  const lines=report.attempts.flatMap((a,i)=>a.change?['Versuch '+(i+1)+' · '+a.change]:[])
  if(report.ok){
    lines.push('Sieg und Replay bestätigt')
    lines.push(last.tests.map(t=>t.hz+' Hz · '+(t.ticks/t.hz).toFixed(1)+' s').join('\n'))
  }else{
    const t=last.tests.at(-1)!
    const problem={won:'Sieg',timeout:'Zeit abgelaufen',lost:'Verloren',stuck:'Kein Fortschritt',replay:'Replay weicht ab'}
    lines.push('Spiel nicht übernommen. '+problem[t.outcome]+' bei '+t.target+'. Bitte Vorgaben anpassen.')
  }
  return lines.join('\n')
}

export function promptPanel(ctx:SceneContext,g:GameDefinition,apply:(g:GameDefinition)=>void){
  const input=el('textarea',{id:'game-prompt',value:draft,maxLength:1000,rows:4})
  input.setAttribute('aria-label','Spielidee')
  const output=el('output',{id:'game-report'})
  output.setAttribute('aria-live','polite')
  const preview=el('p')
  const generate=button('Erzeugen und testen',()=>{
    try {
      const report=prepareGame(ctx.runtime,input.value)
      if(report.ok){
        latest=report
        apply(report.definition)
      }else {
        output.dataset.error='true'
        output.textContent=summary(report)
      }
    }catch(error){output.dataset.error='true';output.textContent=(error as Error).message}
  })
  generate.id='game-generate'
  function update(){
    draft=input.value
    output.textContent=''
    try{
      const p=planGame(draft)
      preview.textContent=[p.mode==='race'?p.gates+' Tore':'Zu Fuß',p.pickups&&p.pickups+' '+p.resource,
        p.enemies&&p.enemies+(p.defeatAll?' Gegner besiegen':' Verfolger'),p.hazards&&p.hazards+' Glutfelder',
        p.door&&'Tür',p.seconds+' s',{easy:'Leicht',normal:'Normal',hard:'Schwer'}[p.difficulty]].filter(Boolean).join(' · ')
    }catch(error){preview.textContent=(error as Error).message}
  }
  input.oninput=update
  update()
  const panel=section('Testarena aus Text',input,preview,generate,output)
  if(latest?.definition===g){
    output.textContent=summary(latest)
    panel.append(button('Bot-Replay speichern',()=>{
      playtest(ctx.runtime,g,60,bytes=>{
        const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/octet-stream'}))
        el('a',{href:url,download:'kern-bot.rply'}).click()
        URL.revokeObjectURL(url)
      })
    }))
  }
  return panel
}
