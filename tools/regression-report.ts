import assert from 'node:assert/strict';
import type {Comparison} from './compare100.ts';

export interface Budgets {median:number; p95:number; floorMs:number}

function spread(values:number[]){
  const sorted=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(values.length/2);
  return {min:sorted[0],median:(sorted[mid]+sorted[Math.floor((values.length-1)/2)])/2,max:sorted.at(-1)!};
}

export function summarize(runs:Comparison[],limits:Budgets){
  assert.ok(runs.length>=3,'Mindestens drei Läufe erforderlich');
  for(const n of [limits.median,limits.p95,limits.floorMs])assert.ok(Number.isFinite(n)&&n>=0,'Ungültiges Budget');
  const rows=[];
  const {cases,...environment}=runs[0];
  const signature=cases.map(({mode,warm,repeats,hash})=>({mode,warm,repeats,hash}));
  assert.deepEqual(signature.map(c=>c.mode),['moving','rest','contacts']);
  for(const {cases,...env} of runs){
    assert.deepEqual(env,environment,'Messumgebung geändert');
    assert.deepEqual(cases.map(({mode,warm,repeats,hash})=>({mode,warm,repeats,hash})),signature,
      'Lastfall oder Zustands-Hash zwischen Läufen verändert');
  }
  for(const [index,{mode}] of cases.entries()){
    for(const phase of ['step','sync'] as const){
      for(const [q,metric] of (['median','p95'] as const).entries()){
        const pairs=runs.map(run=>run.cases[index][phase].map(side=>side[q]));
        for(const pair of pairs)assert.ok(pair.length===2&&pair.every(t=>Number.isFinite(t)&&t>=0),'Ungültige Zeit');
        const baseline=spread(pairs.map(p=>p[0]));
        const current=spread(pairs.map(p=>p[1]));
        // Compare within each pair so machine load affects both sides equally.
        const deltaMs=spread(pairs.map(([a,b])=>b-a));
        const deltaPercent=pairs.every(([a])=>a>0)?spread(pairs.map(([a,b])=>100*(b-a)/a)):null;
        const violations=pairs.filter(([a,b])=>b>Math.max(a+limits.floorMs,a*(1+limits[metric]/100))).length;
        rows.push({mode,phase,metric,baseline,current,deltaMs,deltaPercent,violations,warn:violations>runs.length/2});
      }
    }
  }
  return {environment,signature,rows,warnings:rows.filter(r=>r.warn).length};
}

export function markdown(result:ReturnType<typeof summarize>,limits:Budgets,count:number){
  const names={moving:'Bewegung',rest:'Ruhe',contacts:'Kontaktraster'};
  const ms=(n:number)=>n.toFixed(4);
  const range=(v:{min:number;median:number;max:number})=>ms(v.median)+' ['+ms(v.min)+'–'+ms(v.max)+']';
  const env=result.environment;
  return [
    '# Kern · Physikvergleich','',
    [env.cpu,...env.os,env.node].join(' · '),'',
    count+' Läufe mit 5.000 Körpern bei 60 Hz. Zeiten in ms als Median [Minimum–Maximum] der Läufe. Änderungen sind paarweise berechnet.',
    'Warnung bei Überschreitung in mehr als der Hälfte der Läufe. Grenzen für Median '+limits.median+' %, p95 '+limits.p95+' %, jeweils zusätzlich über '+limits.floorMs+' ms Differenz.','',
    '| Lastfall | Abschnitt | Wert | Referenz | Aktuell | Änderung | Über Budget |',
    '|---|---|---|---:|---:|---:|---:|',
    ...result.rows.map(r=>'| '+[names[r.mode],r.phase==='step'?'Tick':'Matrizen',r.metric,
      range(r.baseline),range(r.current),r.deltaPercent?r.deltaPercent.median.toFixed(2)+' %':ms(r.deltaMs.median)+' ms',
      (r.warn?'**Warnung** ':'')+r.violations+'/'+count].join(' | ')+' |'),
    '',result.warnings+' Warnungen.','',
  ].join('\n');
}
