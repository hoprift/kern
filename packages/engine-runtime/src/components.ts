/** Discrete transactions for authored entities. The host supplies authoritative
 * positions and fixed ticks from its session. No separate simulation clock. */
type Point = [number, number, number]
type Counts = Record<string, number>
export interface ComponentEntity {
    position: Point
    inventory?: Counts
    slots?: number
    interaction?: {action:string, range:number}
    attributes?: Counts
    half?: Point
    abilities?: string[]
}
export interface ComponentDefinition {
    version: 1
    /** Include the authored revision in this ID when changing rules. */
    id: string
    entities: Record<string, ComponentEntity>
    recipes?: Record<string, {cost: Counts, output: Counts, station?: string}>
    abilities?: Record<string, {
        range: number, cooldown: number, damage: number, cost?: Counts
        effect?: {id:string, ticks:number}
    }>
}
export interface ComponentState {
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
    | {type:'interact', target:string, take?:Counts}
    | {type:'craft', recipe:string, station?:string}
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

/** Touching faces are legal. Use terrain and oriented collision queries separately. */
export function canPlace(center:Point,half:Point,obstacles:Iterable<{position:Point,half:Point}>){
    point(center)
    point(half,true)
    for(const box of obstacles){
        point(box.position)
        point(box.half,true)
        if(center.every((n,i)=>Math.abs(n-box.position[i])<half[i]+box.half[i])) return false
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
    if(save!==undefined) check(save.version===1 && save.id===def.id && entries(save.entities).length===specs.length,'incompatible_save')
    for(const [,a] of entries(def.abilities??{})){
        range(a.range)
        count(a.cooldown)
        count(a.damage)
        counts(a.cost??{})
        if(a.effect){ key(a.effect.id); count(a.effect.ticks,1) }
    }
    for(const [,r] of entries(def.recipes??{})){
        counts(r.cost)
        counts(r.output)
        if(r.station!==undefined) key(r.station)
    }
    for(const [id,s] of specs){
        point(s.position)
        if(s.half) point(s.half,true)
        if(s.interaction){ key(s.interaction.action); range(s.interaction.range) }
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
        transaction(state.inventory,{},{},s.slots)
        for(const [name,expires] of entries(counts(state.cooldowns))){
            check(s.abilities?.includes(name) && expires>tick)
        }
        for(const expires of Object.values(counts(state.effects))) check(expires>tick)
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
            case 'interact': {
                const {target,action}=interact(actor,cmd.target)
                if(cmd.take!==undefined){
                    check(target!==actor)
                    const from=transaction(target.inventory,cmd.take,{})
                    const into=transaction(actor.inventory,{},cmd.take,spec.slots)
                    target.inventory=from
                    actor.inventory=into
                }
                return {...cmd,action,tick}
            }
            case 'craft': {
                const recipe=def.recipes?.[key(cmd.recipe)]
                check(recipe,'unknown_recipe')
                if(recipe.station) interact(actor,cmd.station??'',recipe.station)
                actor.inventory=transaction(actor.inventory,recipe.cost,recipe.output,spec.slots)
                break
            }
            case 'use': {
                const a=def.abilities?.[key(cmd.ability)]
                check(a && spec.abilities?.includes(cmd.ability),'unknown_ability')
                check(!actor.cooldowns[cmd.ability],'cooldown')
                const target=near(actor,cmd.target,a.range)
                check((actor.attributes.health??1)>0 && target.attributes.health>0,'inactive')
                const ready=count(tick+a.cooldown)
                const expires=a.effect?count(tick+a.effect.ticks):0
                actor.inventory=transaction(actor.inventory,a.cost??{},{})
                if(a.cooldown) actor.cooldowns[cmd.ability]=ready
                target.attributes.health=Math.max(0,target.attributes.health-a.damage)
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
        canPlace(center:Point,half:Point){
            const boxes=specs.flatMap(([id,s])=>s.half?[{position:entities[id].position,half:s.half}]:[])
            return canPlace(center,half,boxes)
        },
        advance(to:number){
            tick=count(to,tick)
            for(const entity of Object.values(entities)){
                for(const timers of [entity.cooldowns,entity.effects]){
                    for(const id in timers) if(timers[id]<=tick) delete timers[id]
                }
            }
        }
    })
}
