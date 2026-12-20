export interface MissionStep {
    id:string
    dialogue?:{speaker:string;text:string}
    objectives?:{event:string;count:number;each?:boolean}[]
    rewards?:Record<string,number>
    choices?:{id:string;label:string;next:string;cost?:Record<string,number>}[]
    next?:string
    ending?:string
}
export interface MissionChain {
    revision:string
    start:string
    party:string[]
    steps:MissionStep[]
}
export interface MissionInput {
    sequence:number
    actor:string
    type:'event'|'choice'
    id:string
    amount?:number
}
export interface MissionLog {version:1;revision:string;party:string[];inputs:MissionInput[]}

const valid=(s:string)=>typeof s==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(s)&&!(s in Object.prototype)
const quantity=(n:number)=>Number.isSafeInteger(n)&&n>=1&&n<=1000000
function unique(keys:string[]){
    if(!keys.every(valid)||new Set(keys).size!==keys.length)throw Error('MISSION_IDS')
}

/** Replay validated authoritative events, never client-supplied balances or unlocked endings. */
export function createMissions(value:MissionChain,save?:MissionLog){
    const {steps,revision,start,party}=structuredClone(value)
    unique(party)
    unique(steps.map(s=>s.id))
    const graph=new Map(steps.map(s=>[s.id,s]))
    if(!valid(revision)||!graph.has(start)||!party.length||party.length>64||steps.length>512)throw Error('MISSION_PLAN')
    for(const s of steps){
        const {choices=[],objectives=[],rewards={}}=s
        unique(choices.map(c=>c.id))
        unique(objectives.map(o=>o.event))
        for(const c of choices)if(c.cost){
            unique(Object.keys(c.cost))
            if(!Object.values(c.cost).every(quantity))throw Error('MISSION_COST')
        }
        unique(Object.keys(rewards))
        if(!Object.values(rewards).every(quantity)||objectives.some(o=>!quantity(o.count))||
            Number(!!s.next)+Number(!!s.ending)+Number(choices.length>0)!==1||
            (s.ending!==undefined&&!valid(s.ending))||(!choices.length&&!objectives.length))throw Error('MISSION_STEP')
    }
    const visited=new Set<string>()
    const stack=new Set<string>()
    function check(id:string){
        if(stack.has(id)||!graph.has(id))throw Error('MISSION_ROUTE')
        if(visited.has(id))return
        stack.add(id)
        const step=graph.get(id)!
        if(step.next)check(step.next)
        for(const c of step.choices??[])check(c.next)
        stack.delete(id)
        visited.add(id)
    }
    check(start)
    if(visited.size!==steps.length)throw Error('MISSION_UNREACHABLE')
    let current=graph.get(start)!
    let ending:string|undefined
    let progress:Record<string,Record<string,number>>={}
    const balances:Record<string,Record<string,number>>=Object.fromEntries(party.map(p=>[p,{}]))
    const log:MissionLog={version:1,revision,party,inputs:[]}
    const ready=()=>current.objectives?.every(o=>party.every(p=>(progress[o.event]?.[p]??0)>=o.count))??true
    const read=()=>structuredClone({step:current.id,ending,objectives:current.objectives,progress,balances,
        dialogue:ending?undefined:current.dialogue,choices:!ending&&ready()?current.choices??[]:[],sequence:log.inputs.length})
    function dispatch(input:MissionInput){
        const {sequence,actor,type,id,amount=1}=input
        if(ending||sequence!==log.inputs.length+1||!party.includes(actor)||!quantity(amount))throw Error('MISSION_EVENT')
        let next=current.next
        if(type==='event'){
            const rule=current.objectives?.find(o=>o.event===id)
            if(!rule||(progress[id]?.[actor]??0)>=rule.count)throw Error('MISSION_OBJECTIVE')
            const row=progress[id]??={}
            for(const p of rule.each?[actor]:party)row[p]=Math.min(rule.count,(row[p]??0)+amount)
        }else if(type==='choice'&&ready()&&amount===1){
            const choice=current.choices?.find(c=>c.id===id)
            next=choice?.next
            const cost=Object.entries(choice?.cost??{})
            if(cost.some(([item,n])=>(balances[actor][item]??0)<n))throw Error('MISSION_COST')
            for(const [item,n] of cost)balances[actor][item]-=n
            if(!next)throw Error('MISSION_CHOICE')
        }else throw Error('MISSION_EVENT')
        log.inputs.push({sequence,actor,type,id,amount})
        if(!ready()||(!next&&!current.ending))return
        for(const p of party)for(const [item,count] of Object.entries(current.rewards??{}))
            balances[p][item]=(balances[p][item]??0)+count
        const completed=current.id
        ending=current.ending
        if(next){current=graph.get(next)!;progress={}}
        return {completed,ending,next}
    }
    if(save!==undefined){
        if(save.version!==1||save.revision!==revision||!Array.isArray(save.inputs)||!Array.isArray(save.party)||
            save.party.length!==party.length||party.some((p,i)=>save.party[i]!==p))throw Error('MISSION_SAVE')
        for(const input of save.inputs)dispatch(input)
    }
    return Object.freeze({dispatch,read,save:()=>structuredClone(log)})
}

/** Independent achievements can imply earlier steps without erasing pre-existing progress. */
export function advanceMilestones(m:boolean[],rules:Record<number,()=>unknown>,implies:Record<number,number[]>={}){
    const complete=(i:number)=>{
        if(!Number.isSafeInteger(i)||i<0||i>65535)throw Error('MILESTONE_INDEX')
        if(m[i])return
        m[i]=true
        for(const prerequisite of implies[i]??[])complete(prerequisite)
    }
    for(const [key,check] of Object.entries(rules)){
        const index=Number(key)
        if(!m[index]&&check())complete(index)
    }
    return m.findIndex(done=>!done)
}
