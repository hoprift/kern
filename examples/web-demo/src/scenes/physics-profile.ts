import {button,el,section} from '../ui.ts';
import type {SceneContext} from './types.ts';

// Mirrors physics::Phase and the tail of the fixed tick.
const phases=['Integration','Kandidatensuche','Körperkontakte','Bodenkontakte',
  'Vorbereitung','Impulse','Positionskorrektur','Abschluss & Ereignisse','Rest des Ticks'];

export function physicsProfile(ctx:SceneContext,tick:()=>number){
  const summary=el('output',{id:'physics-total'});
  const chart=el('div',{id:'physics-phases'});
  const sample=button('Nächsten Tick messen',()=>{
    const times=ctx.profileStep();
    if(!times)return;
    const total=times.reduce((a,b)=>a+b,0);
    summary.textContent='Tick '+tick()+' · '+total.toFixed(3)+' ms';
    chart.replaceChildren();
    const peak=Math.max(...times);
    phases.forEach((phase,i)=>{
      const value=times[i];
      const line=el('div',{},el('span',{},phase),el('output',{},value.toFixed(3)+' ms'));
      const color=value===peak?'#ffbf63':'#49dabb';
      line.style.cssText='display:flex;justify-content:space-between;padding:5px 0;font-size:12px;background:linear-gradient('+color+','+color+') left bottom / '+(total?100*value/total:0)+'% 2px no-repeat';
      chart.append(line);
    });
  });
  sample.id='physics-step';
  const panel=section('Physikprofil',el('p',{},'Pausiert die Simulation und misst einen Tick. Balken zeigen den Zeitanteil.'),
    sample,el('p',{},summary),chart);
  return {panel,reset(){chart.replaceChildren();summary.textContent='';}};
}
