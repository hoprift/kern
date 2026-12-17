import assert from 'node:assert/strict'
import {createRace,road} from '../../../../racing/server/race.mjs'
const {validInput}=await import('../../../../racing/server/party.mjs')
const {brakeSpeed}=await import('../../../../racing/driving.js')

const players=['coupe','muscle','pickup','surf','rally','hyper'].map((type,id)=>({id,car:{type}}))
const setup={players,track:'alpine',laps:1,action:true,collisions:true,seed:42,race:1}
const input={type:'input',race:1,seq:1,gas:1,brake:0,axis:0,nitro:false,hand:false,fire:0}
assert.ok(validInput(input,0))
for(const change of [{axis:Infinity},{gas:NaN},{fire:3},{seq:-1},{seq:300},{seq:0},{place:1},{score:999},{distance:0},{time:0},{nitro:1}]){
    assert.ok(!validInput({...input,...change},0))
}
for(const collisions of [false,true]){
    const r=createRace({...setup,collisions})
    const [a,b]=r.cars
    Object.assign(a,{distance:80,x:0,v:50})
    Object.assign(b,{distance:84,x:0,v:20})
    r.step()
    assert.equal(r.snapshot().impacts>0,collisions)
    Object.assign(a,{distance:200,x:0,v:40,hit:0,contact:false})
    Object.assign(b,{distance:208,x:0,v:40})
    r.step()
    assert.ok(a.draft)
    r.input(1,input)
    r.input(1,{...input,axis:1})
    for(let i=0;i<60;i++)r.step()
    assert.equal(b.prevGas,0)
    assert.equal(r.snapshot().drivers[1].seq,1)
}
for(const kind of [0,1,2,3,4]){
    const r=createRace({...setup,collisions:false})
    const owner=r.items.cars[3]
    owner.kind=kind
    Object.assign(owner.car,{x:0,distance:0,v:0})
    const target=r.cars[4]
    Object.assign(target,{distance:kind===1?10:16.32,x:kind===1?1.5:0,v:0})
    for(let i=0;i<90;i++)r.step()
    assert.equal(owner.kind,kind,'no automatic throws by human seats')
    r.input(3,{...input,gas:0,fire:1})
    r.step()
    assert.equal(owner.kind,null)
    if(kind>=3)assert.equal(owner.car.power.kind,kind)
    else{
        for(let i=0;i<64;i++)r.step()
        assert.ok(target.notice>0||r.items.cars[4].slow>0,'item '+kind)
    }
}
function run(track,laps,action){
    const r=createRace({...setup,track,laps,action})
    const start=performance.now()
    for(let t=0;t<30000*laps&&!r.done;t++){
        if(t%4===0)for(const c of r.cars){
            const {distance:d,x,v,lateral}=c
            const lane=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
            const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-lane)*2.7+lateral*.35
            const brake=+(v>brakeSpeed(d+9,x))
            r.input(c.id,{...input,seq:1+t/4,gas:1-brake,brake,axis:Math.abs(error)>1?-Math.sign(error):0,fire:r.items?.cars[c.id].kind!=null?1:0})
        }
        r.step()
    }
    const result=r.snapshot()
    console.log(JSON.stringify({track,laps,action,ticks:r.tick,ms:performance.now()-start,contacts:result.impacts,throws:result.throws}))
    assert.ok(r.done&&result.impacts>0)
    if(action)assert.ok(result.throws>0)
    assert.deepEqual(r.cars.map(c=>c.rank).sort(),[1,2,3,4,5,6])
    assert.ok(r.cars.every(c=>c.lapTimes.length===laps&&c.finish>0))
    assert.equal(r.cars.reduce((sum,c)=>sum+c.earned,0),31)
    return result
}
for(const config of [['alpine',1,false],['mesa',2,true],['coast2',3,true]])assert.deepEqual(run(...config),run(...config))
