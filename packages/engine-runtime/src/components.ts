/** Discrete transactions for authored entities. The host supplies authoritative
 * positions and fixed ticks from its session. No separate simulation clock. */
type Point = [number, number, number]
type Counts = Record<string, number>
export interface ComponentEntity {
    position: Point
    inventory?: Counts
    slots?: number
    interaction?: {action:string, range:number}
    regrow?: {ticks:number}
    attributes?: Counts
    half?: Point
    yaw?: number
    abilities?: string[]
}
export interface ComponentDefinition {
    version: 1
    /** Include the authored revision in this ID when changing rules. */
    id: string
    entities: Record<string, ComponentEntity>
    consumables?:Record<string,{attribute:string,amount:number,max:number}>
    recipes?: Record<string, {cost: Counts, output: Counts, station?: string, tools?: Counts}>
    abilities?: Record<string, {
        range: number, cooldown: number, damage: number, cost?: Counts
        spend?: Counts
        armor?: string
        blockedBy?: string
        effect?: {id:string, ticks:number}
    }>
    /** A periodic effect deals damage on each full interval including expiration. */
    periodic?: Record<string,{every:number, damage:number}>
}
export interface ComponentState {
    regrowAt?:number
    position: Point
    inventory: Counts
    attributes: Counts
    cooldowns: Counts
    effects: Counts
}
export interface ComponentSave {
    version: 1
    id: string
    tick: number
    entities: Record<string, ComponentState>
}
export type ComponentCommand = {actor:string} & (
    | {type:'move', position:Point}
    | {type:'consume', item:string}
    | {type:'interact', target:string, take?:Counts}
    | {type:'craft', recipe:string, station?:string, batches?:number}
    | {type:'use', ability:string, target:string}
)
export type ComponentEvent = ComponentCommand & {tick:number, action?:string}

function check(ok:unknown, code='invalid_component'): asserts ok {
    if(!ok) throw Error(code)
}
function key(id:string){
    check(typeof id==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(id) && !(id in Object.prototype))
    return id
}
function count(n:number,min=0){
    check(Number.isSafeInteger(n) && n>=min)
    return n
}
function point(p:Point,positive=false){
    check(Array.isArray(p) && p.length===3)
    for(const n of p) check(Number.isFinite(n) && (!positive || n>0))
    return p
}
function range(n:number){
    check(Number.isFinite(n) && n>=0)
    return n
}
function entries<T>(record:Record<string,T>) {
    check(record && typeof record==='object' && !Array.isArray(record) && Object.getPrototypeOf(record)===Object.prototype)
    const pairs=Object.entries(record)
    for(const [id] of pairs) key(id)
    return pairs
}
function counts(values:Counts,min=1){
    for(const [,n] of entries(values)) count(n,min)
    return values
}
function transaction(current:Counts, cost:Counts, output:Counts, slots?:number){
    const next={...current}
    for(const [id,n] of entries(counts(cost))){
        check(next[id]>=n,'insufficient_items')
        next[id]-=n
        if(!next[id]) delete next[id]
    }
    for(const [id,n] of entries(counts(output))) next[id]=count((next[id]??0)+n)
    check(slots===undefined || Object.keys(next).length<=count(slots),'inventory_full')
    return next
}

export interface PlacementOptions {
    yaw?: number
    terrain?: {height:(x:number,z:number)=>number, tolerance:number}
}
/** Separating axes for upright boxes. Touching faces are legal. */
export function canPlace(center:Point,half:Point,obstacles:Iterable<{position:Point,half:Point,yaw?:number}>,options:PlacementOptions={}){
    point(center)
    point(half,true)
    const yaw=options.yaw??0
    check(Number.isFinite(yaw))
    const c=Math.cos(yaw),s=Math.sin(yaw)
    if(options.terrain){
        const {height,tolerance}=options.terrain
        range(tolerance)
        for(const x of [-half[0],0,half[0]])for(const z of [-half[2],0,half[2]]){
            const ground=height(center[0]+c*x+s*z,center[2]-s*x+c*z)
            if(!Number.isFinite(ground)||Math.abs(ground-(center[1]-half[1]))>tolerance)return false
        }
    }
    for(const box of obstacles){
        point(box.position)
        point(box.half,true)
        const angle=box.yaw??0
        check(Number.isFinite(angle))
        if(Math.abs(center[1]-box.position[1])>=half[1]+box.half[1])continue
        const x=center[0]-box.position[0], z=center[2]-box.position[2]
        const u=Math.abs(Math.cos(yaw-angle)),v=Math.abs(Math.sin(yaw-angle))
        function separated(a:number,b:number,h:Point,k:Point){
            return Math.abs(x*a-z*b)>=h[0]+k[0]*u+k[2]*v-1e-10 ||
                Math.abs(x*b+z*a)>=h[2]+k[2]*u+k[0]*v-1e-10
        }
        if(!separated(c,s,half,box.half)&&!separated(Math.cos(angle),Math.sin(angle),box.half,half))return false
    }
    return true
}

export function createComponents(definition:ComponentDefinition, save?:ComponentSave){
    const def=structuredClone(definition)
    check(def.version===1)
    key(def.id)
    const tick0=save===undefined?0:count(save.tick)
    let tick=tick0
    const entities:Record<string,ComponentState>={}
    const specs=entries(def.entities)
    for(const [,item] of entries(def.consumables??{})){
        key(item.attribute)
        count(item.amount,1)
        count(item.max,1)
    }
    const durations=new Map<string,number>()
    for(const [,e] of entries(def.periodic??{})){
        count(e.every,1)
        count(e.damage,1)
    }
    if(save!==undefined) check(save.version===1 && save.id===def.id && entries(save.entities).length===specs.length,'incompatible_save')
    for(const [,a] of entries(def.abilities??{})){
        range(a.range)
        count(a.cooldown)
        count(a.damage)
        counts(a.cost??{})
        counts(a.spend??{})
        if(a.armor!==undefined)key(a.armor)
        if(a.blockedBy!==undefined)key(a.blockedBy)
        if(a.effect){
            const {id,ticks}=a.effect
            key(id); count(ticks,1)
            if(def.periodic?.[id]){
                check(!durations.has(id)||durations.get(id)===ticks,'ambiguous_effect_duration')
                durations.set(id,ticks)
            }
        }
    }
    for(const [,r] of entries(def.recipes??{})){
        counts(r.cost)
        counts(r.output)
        counts(r.tools??{})
        if(r.station!==undefined) key(r.station)
    }
    for(const [id,s] of specs){
        point(s.position)
        if(s.half) point(s.half,true)
        if(s.yaw!==undefined)check(Number.isFinite(s.yaw))
        if(s.interaction){ key(s.interaction.action); range(s.interaction.range) }
        if(s.regrow){
            count(s.regrow.ticks,1)
            check(s.interaction&&s.inventory&&entries(counts(s.inventory)).length,'missing_harvest')
            transaction(s.inventory,{},{},s.slots)
        }
        if(s.abilities!==undefined){
            check(Array.isArray(s.abilities))
            for(const ability of s.abilities) check(def.abilities?.[key(ability)])
        }
        const initial={position:s.position,inventory:s.inventory??{},attributes:s.attributes??{},cooldowns:{},effects:{}}
        const state:ComponentState=save===undefined?initial:structuredClone(save.entities[id])
        check(state,'missing_entity')
        point(state.position)
        counts(state.attributes,0)
        counts(state.inventory)
        if(state.regrowAt!==undefined){
            check(s.regrow&&count(state.regrowAt,tick+1)-tick<=s.regrow.ticks&&!entries(state.inventory).length,'invalid_regrow')
        }
        transaction(state.inventory,{},{},s.slots)
        for(const [name,expires] of entries(counts(state.cooldowns))){
            check(s.abilities?.includes(name) && expires>tick)
        }
        for(const [name,expires] of entries(counts(state.effects))){
            check(expires>tick)
            if(def.periodic?.[name]){
                const start=expires-(durations.get(name)??0)
                check(start>=0&&start<=tick&&state.attributes.health!==undefined)
            }
        }
        entities[id]=state
    }
    function get(id:string){
        const entity=entities[key(id)]
        check(entity,'unknown_entity')
        return entity
    }
    function near(actor:ComponentState,id:string,distance:number){
        const target=get(id)
        check(Math.hypot(...target.position.map((n,i)=>n-actor.position[i]))<=distance,'out_of_range')
        return target
    }
    function interact(actor:ComponentState,id:string,action?:string){
        const rule=def.entities[key(id)]?.interaction
        check(rule && (action===undefined || action===rule.action),'invalid_interaction')
        return {target:near(actor,id,rule.range),action:rule.action}
    }
    function dispatch(input:ComponentCommand):ComponentEvent {
        const cmd=structuredClone(input)
        const actor=get(cmd.actor)
        const spec=def.entities[cmd.actor]
        switch(cmd.type){
            case 'move':
                actor.position=[...point(cmd.position)]
                break
            case 'consume': {
                const item=def.consumables?.[key(cmd.item)]
                check(item,'unknown_consumable')
                const current=actor.attributes[item.attribute]??0
                check(current<item.max,'attribute_full')
                actor.inventory=transaction(actor.inventory,{[cmd.item]:1},{})
                actor.attributes[item.attribute]=Math.min(item.max,current+item.amount)
                break
            }
            case 'interact': {
                const {target,action}=interact(actor,cmd.target)
                if(cmd.take!==undefined){
                    check(target!==actor)
                    const from=transaction(target.inventory,cmd.take,{})
                    const into=transaction(actor.inventory,{},cmd.take,spec.slots)
                    const regrow=def.entities[cmd.target].regrow
                    if(regrow&&Object.keys(cmd.take).length&&!Object.keys(from).length)
                        target.regrowAt=count(tick+regrow.ticks)
                    target.inventory=from
                    actor.inventory=into
                    if(Object.keys(into).length)delete actor.regrowAt
                }
                return {...cmd,action,tick}
            }
            case 'craft': {
                const recipe=def.recipes?.[key(cmd.recipe)]
                check(recipe,'unknown_recipe')
                if(recipe.station) interact(actor,cmd.station??'',recipe.station)
                const n=count(cmd.batches??1,1)
                const scale=(items:Counts)=>Object.fromEntries(entries(items).map(([k,v])=>[k,count(v*n)]))
                const cost=scale(recipe.cost)
                for(const [id,amount] of entries(recipe.tools??{})){
                    check(actor.inventory[id]>=amount+(cost[id]??0),'missing_tool')
                }
                actor.inventory=transaction(actor.inventory,cost,scale(recipe.output),spec.slots)
                if(Object.keys(actor.inventory).length)delete actor.regrowAt
                break
            }
            case 'use': {
                const a=def.abilities?.[key(cmd.ability)]
                check(a && spec.abilities?.includes(cmd.ability),'unknown_ability')
                check(!actor.cooldowns[cmd.ability],'cooldown')
                check(!a.blockedBy||!actor.effects[a.blockedBy],'disabled')
                const target=near(actor,cmd.target,a.range)
                check((actor.attributes.health??1)>0 && target.attributes.health>0,'inactive')
                const ready=count(tick+a.cooldown)
                const expires=a.effect?count(tick+a.effect.ticks):0
                const spend=entries(a.spend??{})
                for(const [name,value] of spend)check(actor.attributes[name]>=value,'insufficient_attribute')
                const damage=Math.max(0,a.damage-(a.armor?target.attributes[a.armor]??0:0))
                actor.inventory=transaction(actor.inventory,a.cost??{},{})
                for(const [name,value] of spend)actor.attributes[name]-=value
                if(a.cooldown) actor.cooldowns[cmd.ability]=ready
                target.attributes.health=Math.max(0,target.attributes.health-damage)
                if(a.effect) target.effects[a.effect.id]=expires
                break
            }
            default: throw Error('unknown_command')
        }
        return {...cmd,tick}
    }
    const read=()=>structuredClone(entities)
    return Object.freeze({
        dispatch, read,
        save:():ComponentSave=>({version:1,id:def.id,tick,entities:read()}),
        canPlace(center:Point,half:Point,options?:PlacementOptions){
            const boxes=specs.flatMap(([id,s])=>s.half?[{position:entities[id].position,half:s.half,yaw:s.yaw}]:[])
            return canPlace(center,half,boxes,options)
        },
        advance(to:number){
            const previous=tick
            tick=count(to,tick)
            const events:{type:'regrow',target:string,tick:number}[]=[]
            for(const [target,spec] of specs){
                const entity=entities[target]
                if(entity.regrowAt!==undefined&&entity.regrowAt<=tick){
                    if(!Object.keys(entity.inventory).length){
                        entity.inventory={...spec.inventory}
                        events.push({type:'regrow',target,tick:entity.regrowAt})
                    }
                    delete entity.regrowAt
                }
                for(const [name,end] of Object.entries(entity.effects)){
                    const rule=def.periodic?.[name]
                    if(!rule)continue
                    const start=end-durations.get(name)!
                    const pulses=Math.floor((Math.min(tick,end)-start)/rule.every)-Math.floor((previous-start)/rule.every)
                    entity.attributes.health=Math.max(0,entity.attributes.health-pulses*rule.damage)
                }
                for(const timers of [entity.cooldowns,entity.effects]){
                    for(const id in timers) if(timers[id]<=tick) delete timers[id]
                }
            }
            return events
        }
    })
}
