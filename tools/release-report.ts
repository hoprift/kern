import {memoryTrend} from './memory-trend.ts'

type Status='green'|'yellow'|'red'
type Row={name:string;status:Status;detail:string}
type Run={mode:string;firstTickMs:number;frameMs:{p95:number};frames:number;hz:number;begin:number;end:number}
type Quality={
    ok:boolean;quick:boolean
    longRuns:{scene:string;ticks:number;finite:boolean;deterministic:boolean;wasmGrowthBytes:number}[]
    sceneSwitches:{cycles:number;wasmGrowthBytes:number;gcAvailable:boolean}
    stability:Record<string,{finite:boolean;ticks:number}>
    viewsAfterGrowth:{freshViewValid:boolean;oldViewDetached:boolean}
}
const positive=(n:number)=>Number.isFinite(n)&&n>0
const status=(rows:Row[]):Status=>rows.some(r=>r.status==='red')?'red':rows.some(r=>r.status==='yellow')?'yellow':'green'
function check(value:unknown):asserts value {
    if(!value) throw Error('Prüfkriterium verletzt oder Daten unvollständig')
}

export function report(codes:Readonly<Record<string,number>>,read:(id:string)=>unknown) {
    const rows:Row[]=[]
    function gate(name:string,ids:string[],evaluate:()=>string=()=>ids.join(', ')) {
        const failed=ids.filter(id=>codes[id]!==0 && !(id==='memory'&&codes[id]===2))
        try {
            if(failed.length) throw Error('Fehlgeschlagen oder fehlt · '+failed.join(', '))
            rows.push({name,status:'green',detail:evaluate()})
        } catch(e) {rows.push({name,status:'red',detail:(e as Error).message})}
    }
    gate('Build und Tests',['format','clippy','wasmClippy','build','tests','version'])
    gate('Engine und Abhängigkeiten',['validation','dependencies'],()=>{
        const v=read('validation') as {ok:boolean;summary:{checks:number;passed:number;failed:number}}
        const d=read('dependencies') as {ok:boolean;cycles:unknown[]}
        check(v.ok && v.summary.checks>0 && v.summary.passed===v.summary.checks && v.summary.failed===0)
        check(d.ok && Array.isArray(d.cycles) && !d.cycles.length)
        return v.summary.checks+' Prüfungen, keine Modulzyklen'
    })
    gate('SDK in Node und Browser',['sdk'],()=>{
        const s=read('sdk') as {ok:boolean;version:string;abi:number;node:unknown;web:unknown}
        check(s.ok && s.version && s.abi===1 && s.node && s.web)
        return 'Kern '+s.version+' · ABI '+s.abi
    })
    gate('Langläufe und Physik',['quality'],()=>{
        const q=read('quality') as Quality
        check(q.ok && q.quick===false)
        for(const scene of ['racing','forma-large','physics-pit-100','characters-10','directional-10']) {
            const r=q.longRuns.find(r=>r.scene===scene)
            if(!r || !(r.ticks>=100000 && r.finite && r.deterministic && r.wasmGrowthBytes===0))
                throw Error('Langlauf prüfen · '+scene)
        }
        for(const name of ['resting','pileup','pit-1000']) check(q.stability[name].finite && q.stability[name].ticks>=20000)
        check(q.sceneSwitches.cycles>=200 && q.sceneSwitches.gcAvailable && q.sceneSwitches.wasmGrowthBytes===0)
        check(q.viewsAfterGrowth.freshViewValid && q.viewsAfterGrowth.oldViewDetached)
        return '5 Szenen mit je 100.000 Ticks, 200 Wechselzyklen'
    })
    gate('Browserspeicher',['memory'],()=>{
        const m=read('memory') as {cycles:number;samples:Parameters<typeof memoryTrend>[0]}
        check(m.cycles>=50 && ['switch','reset'].every(k=>m.samples.filter(s=>s.kind===k).length===m.cycles+1))
        const warnings=memoryTrend(m.samples).filter(r=>r.warn)
        if(warnings.length) throw Error(warnings.map(w=>w.kind+' · '+w.key).join(', '))
        check(codes.memory===0)
        return m.cycles+' Zyklen je Reihe ohne Trendwarnung'
    })
    for(const mode of ['moving','contacts']) {
        gate(mode==='moving'?'Kugelregen':'Dichtes Raster',['frames'],()=>{
            const f=read('frames') as {runs:Run[];gpu:string;browser:string}
            const runs=f.runs.filter(r=>r.mode===mode)
            check(f.gpu && f.browser && runs.length===3 && runs.every(r=>
                r.frames===720 && r.end-r.begin>=120 && r.hz===60 && positive(r.frameMs.p95) && positive(r.firstTickMs)))
            const median=(values:number[])=>values.sort((a,b)=>a-b)[1]
            const frame=median(runs.map(r=>r.frameMs.p95)),first=median(runs.map(r=>r.firstTickMs))
            const text='Bildabstand p95 '+frame.toFixed(2)+' ms · erster Tick '+first.toFixed(2)+' ms'
            // Frame timestamps are quantized. Compare at 0.1 ms resolution.
            if(Math.round(frame*10)>167 || first>1000/60) throw Error('60-Hz-Budget überschritten · '+text)
            return text
        })
    }
    gate('Netzwerk und Replays',['stress','interactions','sprint','course'])
    const local=status(rows)
    rows.push({name:'Zielgeräte',status:'yellow',detail:'Geräte und Qualitätsstufen festlegen, Messungen je Kombination prüfen.'},
        {name:'Reales Netz',status:'yellow',detail:'Getrennte Rechner mit realen Verbindungen prüfen.'})
    return {local,status:status(rows),rows}
}
