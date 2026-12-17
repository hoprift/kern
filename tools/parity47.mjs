// Compare a preserved local Phase 46 build with Racing's direct Kern integration.
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {createRace,road} from '../../racing/server/race.mjs'
import {brakeSpeed} from '../../racing/driving.js'

if(!process.argv[2])throw Error('Pfad zum alten lokalen Paket fehlt')
const file=pathToFileURL(resolve(process.argv[2],'worker44.mjs')).href
const hook=registerHooks({load(url,ctx,next){
    const result=next(url,ctx)
    if(url!==file)return result
    const code=result.source.toString()
    const cut=code.indexOf('var race = createRace(workerData)')
    assert.ok(cut>0,'Phase 46 worker expected')
    return {...result,source:code.slice(0,cut)+'export {createRace}'}
}})
const old=await import(file)
hook.deregister()
const players=['coupe','muscle','pickup','surf','rally','hyper'].map((type,id)=>({id,car:{type}}))
for(const [track,laps,action] of [['alpine',1,false],['mesa',2,true],['coast2',3,true]]){
    const settings={players,track,laps,action,collisions:true,seed:42,race:1}
    const current=createRace(settings),before=old.createRace(settings)
    for(let t=0;t<30000*laps&&!current.done;t++){
        if(t%4===0)for(const {id,distance:d,x,v,lateral} of current.cars){
            const lane=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
            const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-lane)*2.7+lateral*.35
            const brake=+(v>brakeSpeed(d+9,x))
            const input={seq:1+t/4,gas:1-brake,brake,hand:false,nitro:false,axis:Math.abs(error)>1?-Math.sign(error):0,
                fire:current.items?.cars[id].kind!=null?1:0}
            for(const r of [before,current])r.input(id,input)
        }
        assert.equal(current.step(),before.step())
        if(current.tick%6===0||current.done){
            const data=r=>JSON.parse(JSON.stringify(r.snapshot()))
            assert.deepEqual(data(current),data(before),track+' tick '+current.tick)
        }
    }
    assert.ok(current.done&&before.done)
    console.log({track,laps,ticks:current.tick,contacts:current.snapshot().impacts,throws:current.snapshot().throws})
}
