import {generateGame,planGame,type GamePlan} from './game-plan.ts'
import {parseGame,type GameDefinition,type Trigger} from './game-definition.ts'
import {evaluateBalance,type BalanceOptions} from './balance.ts'

export interface RuleNode {id:string;rule:Trigger}
export function ruleGraph(definition:GameDefinition):RuleNode[]{
    return parseGame(definition).objects.flatMap(o=>o.trigger?[{id:o.id,rule:structuredClone(o.trigger)}]:[])
}
export function compileRules(definition:GameDefinition,nodes:RuleNode[]){
    const d=structuredClone(parseGame(definition))
    const byId=new Map(nodes.map(n=>[n.id,n.rule]))
    if(byId.size!==nodes.length)throw Error('Doppelte Regel')
    for(const o of d.objects)if(o.trigger){
        const rule=byId.get(o.id)
        if(!rule)throw Error('Fehlende Regel '+o.id)
        o.trigger=structuredClone(rule)
        byId.delete(o.id)
    }
    if(byId.size)throw Error('Unbekannte Regel')
    return parseGame(d)
}
export function generateScenario(idea:string|GamePlan,ordered=false){
    const d=generateGame(typeof idea==='string'?planGame(idea):idea)
    if(!ordered)return d
    const graph=ruleGraph(d)
    let previous:string|undefined
    for(const node of graph){
        if(node.rule.once===false)continue
        if(previous)node.rule.requires=[...new Set([...(node.rule.requires??[]),previous])]
        previous=node.id
    }
    return compileRules(d,graph)
}
// Search a small, reproducible set of alternatives without changing mission objectives.
export function optimizeScenario(runtime:Parameters<typeof evaluateBalance>[0],definition:GameDefinition,
    target=.75,options:BalanceOptions={}){
    if(!Number.isFinite(target)||target<0||target>1)throw Error('Invalid target')
    const original=parseGame(definition)
    const baseline=evaluateBalance(runtime,original,options)
    const loss=(report:typeof baseline)=>Math.abs(report.winRate-target)
    let best=baseline,proposal=original,change='none'
    const easier=baseline.winRate<target
    for(const axis of ['combat','gates','time','combined']){
        const d=structuredClone(original)
        if(axis==='combat'||axis==='combined')for(const enemy of d.combat?.enemies??[]){
            enemy.damage=Math.max(1,Math.round(enemy.damage*(easier?.65:1.25)))
            enemy.speed=Math.min(6,enemy.speed*(easier?.8:1.1))
        }
        if((axis==='gates'||axis==='combined')&&d.player.controller==='vehicle')
            for(const o of d.objects)if(o.kind==='gate'||o.kind==='finish')o.half[0]=Math.min(5,Math.max(1,o.half[0]*(easier?1.3:.75)))
        if(axis==='time'||axis==='combined')d.seconds=Math.max(1,Math.min(options.maxSeconds??90,Math.round(d.seconds*(easier?2:.6))))
        if(JSON.stringify(d)===JSON.stringify(original))continue
        const report=evaluateBalance(runtime,d,options)
        if(!report.capped&&loss(report)<loss(best)){best=report;proposal=d;change=axis}
    }
    const used=new Set(baseline.runs.map(r=>r.seed))
    const seeds=[...used].map(seed=>{
        let n=(seed+65537)>>>0
        while(used.has(n))n=(n+1)>>>0
        used.add(n)
        return n
    })
    const before=evaluateBalance(runtime,original,{...options,seeds})
    const after=proposal===original?before:evaluateBalance(runtime,proposal,{...options,seeds})
    const accepted=!baseline.capped&&!before.capped&&!after.capped&&loss(after)<loss(before)
    return {accepted,change:accepted?change:'none',definition:structuredClone(accepted?proposal:original),baseline,best,before,after}
}
