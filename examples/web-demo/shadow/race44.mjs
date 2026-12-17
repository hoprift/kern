// One isolated worker per race: the Racing route modules contain mutable course bindings.
import {registerHooks} from 'node:module'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {instrumentDriving,instrumentAction} from './overlay40.mjs'
import {offlineModule} from './offline43.mjs'
const {wasm}=await loadNodeRuntime()
globalThis.kernRace={raceStage:wasm.race_stage,partyImpact:wasm.party_impact,raceMotion:wasm.race_motion,raceItems:wasm.race_items}
const hook=registerHooks({load(url,ctx,next){
    const result=next(url,ctx)
    if(!url.includes('/racing/')||!url.endsWith('.js'))return result
    const name=url.split('/').pop(),src=result.source.toString()
    const source=name==='driving.js'?instrumentDriving(src):name==='action.js'?instrumentAction(src):offlineModule(name,src)
    return source?{...result,source}:result
}})
const driving=await import('../../../../racing/driving.js')
const {offlineAction}=await import('../../../../racing/action.js')
const {offlineField}=await import('../../../../racing/stunts.js')
export const road=await import('../../../../racing/route.js')
hook.deregister()
const dt=1/120
const zero={axis:0,gas:0,brake:0,hand:false,nitro:false}
const inactive=c=>!!(c.gone||c.finish)
function keys(m){
    const k=new Set()
    if(m.hand)k.add(' ')
    if(m.nitro)k.add('shift')
    return Object.assign(k,{axis:m.axis,gas:m.gas,brake:m.brake})
}
const idle=keys(zero)
function view(c){
    return {d:c.distance,x:c.x,speed:c.v,lift:c.lift,air:c.air,finish:c.finish,gone:c.gone,power:c.power}
}
export function createRace({players,track,laps,action,collisions,seed,race}){
    driving.loadCourse(road.courses.find(c=>c.id===track))
    const goal=laps*road.length
    const cars=players.map(({id,car},i)=>Object.assign(driving.newDriver(car.type,true),{
        id,x:(i-(players.length-1)/2)*3,finish:0,gone:false,itemSeed:seed,rank:i+1,earned:0,topSpeed:0
    }))
    const controls=cars.map(()=>({seq:0,k:idle,until:0,fire:0,held:false}))
    const items=action?offlineAction(cars[0],cars.slice(1),true):null
    const pairs=[]
    for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++)pairs.push([cars[i],cars[j]])
    const contacts=new Float64Array(19*pairs.length)
    const field=new Float64Array(1+12*cars.length)
    field[0]=road.length
    let tick=0,impacts=0,throws=0
    function input(id,m,remaining=0){
        const i=cars.findIndex(c=>c.id===id)
        if(i<0||inactive(cars[i]))return
        const u=controls[i]
        if(m.seq<=u.seq)return
        if(m.gas>0&&!u.held&&remaining<=.42&&tick<=21&&!m.brake)driving.launch(cars[i],remaining-tick*dt)
        u.held=m.gas>0;u.seq=m.seq;u.k=keys(m);u.until=tick+36
        if(m.fire)u.fire=m.fire
    }
    function collide(){
        for(const [i,[a,b]] of pairs.entries()){
            const disabled=inactive(a)||inactive(b)||a.power||b.power||
                road.onDeck(a.distance,a.x)!==road.onDeck(b.distance,b.x)
            contacts.set([a.distance,a.x,driving.signedSpeed(a),a.lift,b.distance,b.x,driving.signedSpeed(b),b.lift,0,+!!disabled],i*19)
        }
        if(!wasm.road_pairs(contacts,road.length,dt))throw Error('Kontaktfeld')
        for(const [i,[a,b]] of pairs.entries()){
            const k=i*19
            if(!contacts[k+17])continue
            const dx=contacts[k+11],dv=contacts[k+12],hard=!!contacts[k+15],fresh=!!contacts[k+16]
            driving.partyImpact(a,{dx,dv,hard,fresh,back:contacts[k+13]})
            driving.partyImpact(b,{dx:-dx,dv:-dv,hard,fresh,back:contacts[k+14]})
            impacts++
        }
    }
    function step(){
        tick++
        let changed=false
        for(const [i,c] of cars.entries()){
            if(inactive(c))continue
            const u=controls[i]
            if(tick>u.until){u.k=idle;u.held=false}
            if(u.fire&&items&&items.cars[i].kind!=null){items.launch(items.cars[i],u.fire<0);throws++}
            u.fire=0
            driving.driveCar(c,u.k,dt)
            c.topSpeed=Math.max(c.topSpeed,c.v)
            if(c.lapTimes.length===laps){c.finish=c.lastLap;changed=true}
        }
        if(collisions)collide()
        for(const [i,c] of cars.entries()){
            if(!c.gone&&(!c.finish||c.crossing)){
                offlineField(c,cars.filter(other=>other!==c).map(view),goal)
                c.crossing=0
            }
            field.set([c.distance,c.x,driving.signedSpeed(c),c.lift,+c.gone,
                +!!(c.air||c.hit||c.contact||c.power),+c.boost,c.nitro,c.finish],1+12*i)
        }
        if(!wasm.race_stage(14,field))throw Error('Rennwertung')
        for(const [i,c] of cars.entries()){
            const k=1+12*i
            c.nitro=field[k+7];c.tow=field[k+9];c.draft=c.tow>.04;c.rank=field[k+10];c.earned=field[k+11]
        }
        items?.step(dt)
        return changed
    }
    function snapshot(){
        return {type:'frame',tick,race,impacts,throws,drivers:cars.map((c,i)=>{
            const {spec,itemSeed,...state}=c
            return {id:c.id,seq:controls[i].seq,state,kind:items?.cars[i].kind??null,
                pose:[c.distance,c.x,driving.signedSpeed(c),c.yaw,c.lift,c.tilt,c.steer,c.bodyRoll,c.airRoll,+c.boost]}
        }),items:items?{time:items.time,boxes:items.boxes.map(b=>b.ready),
            shots:items.shots.map(({owner,...s})=>s)}:null}
    }
    return {input,step,snapshot,cars,items,get tick(){return tick},get done(){return cars.every(inactive)},
        leave(id){const c=cars.find(c=>c.id===id);if(c)c.gone=true}}
}
