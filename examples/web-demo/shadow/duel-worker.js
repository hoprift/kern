// Receives controls and weapon definitions only. No authoritative damage or scores.
import {init} from './sdk/index.js'
const loading=init()
let kernel
const state=new Float64Array(41)
let elapsed=0
self.onmessage=async({data})=>{
    if(data.weapons){
        kernel=await loading
        state.set(data.weapons,18)
        postMessage({ready:true})
        return
    }
    const start=performance.now()
    const {seat,shot,distance,head,faces,ray}=data
    if(faces&&!kernel.shotBatch(faces,ray))throw Error('Strahlprüfung fehlgeschlagen')
    if(!shot){
        for(let i=0;i<2;i++)state.set([100,100,state[i*9+2],0,state[18],state[27],1,0,0],9*i)
    }
    state[38]=distance
    for(let i=0;i<60;i++){
        state[36+seat]=i===59?(faces?4+ray[13]:head?6:5):shot===1&&i===0?2:0
        if(!kernel.duelTick(state))throw Error('Ungültiger Duellschritt')
    }
    state[36+seat]=0
    elapsed+=performance.now()-start
    const target=(1-seat)*9
    postMessage({tag:ray?.[13],hp:state[target],shield:state[target+1],damage:state[39+seat],scores:[state[2],state[11]],elapsed})
}
