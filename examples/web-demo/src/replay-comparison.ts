import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { recordDriveScript } from '../../../packages/engine-runtime/src/replay.ts';
import { compareReplays } from '../../../packages/engine-runtime/src/replay-compare.ts';
import type { DemoScene } from './scenes/types.ts';
import { button, el, selectInput } from './ui.ts';
import './replay-comparison.css';

type Report=Awaited<ReturnType<typeof compareReplays>>;
const names:Record<string,string>={
  position:'Position · m',rotation:'Quaternion',scale:'Skalierung',linearVelocity:'Tempo · m/s',
  angularVelocity:'Drehung · rad/s',activity:'Aktivität',vehicle:'Fahrzeug',player:'Spieler',
  compound:'Verbund',collider:'Kollisionsform',body:'Körper',character:'Figur',presence:'Vorhanden',
};
const format=(v:number|string|boolean)=>typeof v==='number'?v.toLocaleString('de-DE',{maximumSignificantDigits:8}):
  typeof v==='boolean'?(v?'ja':'nein'):v;

function render(result:HTMLElement,r:Report) {
  const title=r.identical?'Gleicher Verlauf':r.reason==='length'?'Aufnahme '+(r.ticks.a<r.ticks.b?'A':'B')+' endet früher':
    r.reason==='recordedHash'?'Gespeicherte Endwerte weichen ab':'Erste Abweichung';
  const tick=r.firstDivergentTick;
  const line=el('div',{className:'compare-line'});
  line.style.setProperty('--until',100*(tick??r.ticks.compared)/Math.max(1,r.ticks.a,r.ticks.b)+'%');
  result.replaceChildren(el('h3',{},title,el('strong',{},tick===null?r.ticks.compared+' Ticks':'Tick '+tick)),line,
    el('small',{},'A · '+r.ticks.a+' Ticks   /   B · '+r.ticks.b+' Ticks   /   '+r.ticks.compared+' Schritte verglichen'));
  for(const key of ['a','b'] as const) {
    const error=r.checkpointErrors[key];
    if(error) result.append(el('p',{},'Prüfpunkt '+key.toUpperCase()+' weicht bei Tick '+error.split(' ')[0]+' von der Aufzeichnung ab.'));
  }
  if(!r.divergence) return;
  const {items,more}=r.divergence.entities;
  if(!items.length) result.append(el('p',{},'Der Weltzustand weicht ab. Keine Unterschiede an den geprüften Entities.'));
  for(const {id,changes} of items) {
    const table=el('table');
    const header=table.createTHead().insertRow();
    for(const text of ['Entity '+id,'A · Soll','B · Ist','Differenz']) header.append(el('th',{},text));
    const body=table.createTBody();
    for(const {component,axis,expected,actual} of changes) {
      const row=body.insertRow();
      const delta=typeof expected==='number' && typeof actual==='number'?format(actual-expected):'≠';
      for(const value of [names[component]+(axis?' · '+axis.toUpperCase():''),format(expected),format(actual),delta])
        row.insertCell().textContent=value;
    }
    result.append(table);
  }
  if(more) result.append(el('p',{},more+' weitere Entities im CLI-Bericht mit --max abrufbar.'));
  result.append(el('small',{},'Differenz = B − A. Für interne Komponenten werden Prüfsummen angezeigt.'));
}

export function comparisonButton(rt:EngineRuntime,last:()=>Uint8Array|null,source:()=>DemoScene['source']) {
  const dialog=el('dialog',{className:'replay-comparison'});
  const result=el('div');
  result.setAttribute('aria-live','polite');
  const controls=el('fieldset');
  function input(label:string,initial:string) {
    const file=el('input',{type:'file',accept:'.rply',hidden:true});
    const select=selectInput([['last','Letzte Aufnahme'],['file','Datei öffnen …'],['accelerate','Geradeaus'],
      ['turn_right','Rechtskurve'],['brake','Vollbremsung'],['slalom','Slalom'],['handbrake_drift','Handbremse']],
      initial,v=>{file.hidden=v!=='file';result.replaceChildren()});
    file.onchange=()=>result.replaceChildren();
    controls.append(el('label',{},label,select,file));
    return async()=>{
      if(select.value==='last') {
        const bytes=last();
        if(!bytes) throw Error('Noch keine Aufnahme vorhanden.');
        return bytes;
      }
      if(select.value!=='file') return recordDriveScript(rt,select.value);
      const f=file.files?.[0];
      if(!f) throw Error('Bitte eine Replay-Datei auswählen.');
      return new Uint8Array(await f.arrayBuffer());
    };
  }
  const a=input('A · Referenz','accelerate'),b=input('B · Vergleich','turn_right');
  let generation=0;
  async function run() {
    const id=++generation;
    controls.disabled=true;
    result.textContent='Aufnahmen werden verglichen …';
    try {
      const world=source();
      const [left,right]=await Promise.all([a(),b()]);
      const report=await compareReplays(rt,left,right,{
        track:async key=>world?.revision===key?world?.layout:undefined,
        yieldControl:async()=>{
          await new Promise(resolve=>setTimeout(resolve,0));
          if(id!==generation) throw Error('Abgebrochen');
        },
      });
      if(id===generation) render(result,report);
    } catch(e) { if(id===generation) result.textContent=(e as Error).message; }
    finally { if(id===generation) controls.disabled=false; }
  }
  controls.append(button('Vergleichen',run));
  dialog.append(el('header',{},el('h2',{},'Replay-Diagnose'),button('Schließen',()=>dialog.close())),controls,result);
  dialog.onclose=()=>{generation++;controls.disabled=false;result.replaceChildren()};
  document.body.append(dialog);
  return button('A/B',()=>dialog.showModal(),'Zwei Replays vergleichen');
}
