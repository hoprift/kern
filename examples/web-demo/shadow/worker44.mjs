import {parentPort,workerData} from 'node:worker_threads'
import {createRace} from './race44.mjs'
const race=createRace(workerData)
let start=Infinity,timer
const now=()=>performance.timeOrigin+performance.now()
function pump(){
    const due=Math.min(race.tick+24,Math.floor((now()-start)*.12))
    while(race.tick<due){
        const changed=race.step()
        if(changed||race.tick%6===0||race.done)parentPort.postMessage(race.snapshot())
        if(race.done){clearInterval(timer);break}
    }
}
parentPort.on('message',m=>{
    if(m.type==='go'&&!timer){start=m.at;timer=setInterval(pump,5)}
    if(m.type==='leave')race.leave(m.id)
    if(m.type==='input'&&timer){
        pump()
        race.input(m.id,m,Math.max(0,(start-now())/1000))
    }
})
parentPort.postMessage({type:'loaded'})
