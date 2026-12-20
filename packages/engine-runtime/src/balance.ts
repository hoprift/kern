import {CHARACTER_ACTION} from './character.ts'
import {ATTACK, USE} from './game.ts'
import {parseGame,type GameDefinition} from './game-definition.ts'
import type {Gameplay} from './gameplay.ts'

interface Simulation {gameplay(definition:GameDefinition):Gameplay}
export type BalanceStrategy='rush'|'careful'|'collector'
export interface BalanceOptions {
    seeds?:readonly number[]
    strategies?:readonly BalanceStrategy[]
    maxSeconds?:number
}
const styles={rush:1,careful:.72,collector:.85}

/** Play through the actual fixed-step runtime. Seeds vary reaction time and steering,
 * not the simulation clock. Intentionally limited to arena objectives. */
function trial(runtime:Simulation,d:GameDefinition,seed:number,strategy:BalanceStrategy,limit:number) {
    const game=runtime.gameplay(d)
    try {
        let random=seed
        const sample=()=>((random=(Math.imul(random,1664525)+1013904223)>>>0)/4294967296)
        const delay=Math.floor(sample()*24)+(strategy==='careful'?12:0)
        const speed=styles[strategy]*(.85+.15*sample())
        const rules=d.objects.filter(o=>o.trigger)
        let frame=game.step()
        let resourceGain=0,minHealth=d.player.health,spawnClearance=Infinity
        game.start()
        for(let i=0;i<limit*game.tickRate && game.status==='running';i++){
            const {state,transforms:t}=frame
            const index=t.ids.indexOf(state.actor)
            if(index<0||index>=t.count)throw Error('BALANCE_ACTOR')
            const x=t.data[index*t.stride],z=t.data[index*t.stride+2]
            if(i===0)for(const e of state.combat?.enemies??[])
                spawnClearance=Math.min(spawnClearance,Math.hypot(e.x-x,e.z-z))
            const fired=state.game!.fired
            const objectives=rules.filter((o,j)=>o.kind!=='hazard'&&o.trigger?.end!=='lose'&&!(fired&(1<<j)))
            const target=(strategy==='collector'&&objectives.find(o=>o.kind==='pickup'))||objectives[0]
            let [tx,,tz]=target?.center??[x,0,z]
            let hold=false
            if(d.combat?.clear){
                let nearest=Infinity
                for(const e of state.combat?.enemies??[]){
                    const dist=Math.hypot(e.x-x,e.z-z)
                    if(e.health>0&&dist<nearest){nearest=dist;tx=e.x;tz=e.z}
                }
                hold=nearest<d.combat.weapon.range*(strategy==='rush'?.45:.8)
            }
            const scale=hold?0:speed/Math.max(.5,Math.hypot(tx-x,z-tz))
            const actions=CHARACTER_ACTION.directional|ATTACK|(i%2?0:USE)
            frame=game.step(i<delay?undefined:state.vehicle?{x:0,y:speed,actions:0}:
                {x:(tx-x)*scale,y:(z-tz)*scale,actions})
            const after=frame.state.game!
            resourceGain+=Math.max(0,after.resource-state.game!.resource)
            minHealth=Math.min(minHealth,after.health)
        }
        const {phase,tick,score,game:result}=frame.state
        return {seed,strategy,outcome:phase==='running'?'capped':phase,seconds:tick/game.tickRate,
            score,minHealth,resourceGain,remaining:result!.resource,spawnClearance:Number.isFinite(spawnClearance)?spawnClearance:null}
    } finally { game.dispose() }
}

export function evaluateBalance(runtime:Simulation,definition:GameDefinition,options:BalanceOptions={}) {
    const d=parseGame(definition)
    const {seeds=[1,29,101],strategies=['rush','careful','collector'],maxSeconds=90}=options
    if(d.world!=='arena'||!seeds.length||!strategies.length||seeds.length*strategies.length>64||
        seeds.some(s=>!Number.isInteger(s)||s<0||s>0xffffffff)||strategies.some(s=>!Object.hasOwn(styles,s))||
        !Number.isInteger(maxSeconds)||maxSeconds<1||maxSeconds>180)throw Error('BALANCE_OPTIONS')
    const runs=seeds.flatMap(seed=>strategies.map(strategy=>trial(runtime,d,seed,strategy,maxSeconds)))
    const mean=(get:(run:typeof runs[number])=>number)=>runs.reduce((sum,r)=>sum+get(r),0)/runs.length
    const winRate=mean(r=>Number(r.outcome==='won'))
    const clearance=Math.min(...runs.map(r=>r.spawnClearance??Infinity))
    return {runs,winRate,meanSeconds:mean(r=>r.seconds),meanResources:mean(r=>r.resourceGain),
        minSpawnClearance:Number.isFinite(clearance)?clearance:null,
        difficulty:winRate<.35?'hard':winRate>.8?'easy':'normal',capped:runs.filter(r=>r.outcome==='capped').length}
}

/** Compare deadlines on paired seeds. Accept only if unseen seeds also improve. */
export function tuneBalance(runtime:Simulation,definition:GameDefinition,target=.7,options:BalanceOptions={}) {
    if(!Number.isFinite(target)||target<0||target>1)throw Error('BALANCE_TARGET')
    const original=parseGame(definition)
    const baseline=evaluateBalance(runtime,original,options)
    const error=(report:typeof baseline)=>Math.abs(report.winRate-target)
    let candidate=original, best=baseline
    const factors=baseline.winRate<target?[1.5,2,4]:[.75,.5,.25]
    for(const factor of factors){
        const seconds=Math.max(1,Math.min(3600,Math.round(original.seconds*factor)))
        if(seconds===original.seconds||seconds>(options.maxSeconds??90))continue
        const tuned={...original,seconds}
        const report=evaluateBalance(runtime,tuned,options)
        if(!report.capped&&error(report)<error(best)){candidate=tuned;best=report}
    }
    const used=new Set(baseline.runs.map(r=>r.seed))
    const seeds=[...used].map(seed=>{
        let next=(seed^0x9e3779b9)>>>0
        while(used.has(next))next=(next+1)>>>0
        used.add(next)
        return next
    })
    const before=evaluateBalance(runtime,original,{...options,seeds})
    const after=candidate===original?before:evaluateBalance(runtime,candidate,{...options,seeds})
    const accepted=!baseline.capped&&!before.capped&&!after.capped&&error(after)<error(before)
    return {accepted,definition:structuredClone(accepted?candidate:original),baseline,best,verification:{before,after}}
}
