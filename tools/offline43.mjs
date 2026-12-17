import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'

const file=fileURLToPath(new URL('./pilot41.mjs',import.meta.url))
const parts=4
const runs=[]
await Promise.all(Array.from({length:parts},(_,part)=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[file],{windowsHide:true,stdio:['ignore','pipe','inherit'],
        env:{...process.env,KERN_RACE_PART:String(part),KERN_RACE_PARTS:String(parts)}})
    createInterface({input:child.stdout}).on('line',line=>{
        if(line.startsWith('{'))runs.push(JSON.parse(line))
        console.log(line)
    })
    child.on('error',reject)
    child.on('close',code=>code===0?resolve():reject(Error('Rennserie '+part+' fehlgeschlagen')))
})))
const classic=runs.filter(r=>!r.action)
const unique=new Set(classic.map(r=>[r.track,r.type,r.count].join('/')))
assert.equal(unique.size,320)
assert.equal(runs.length,326)
for(const count of [0,5]){
    const results=classic.filter(r=>r.count===count)
    const times=results.map(r=>r.ms/r.t).sort((a,b)=>a-b)
    console.log(JSON.stringify({count,runs:results.length,ticks:results.reduce((sum,r)=>sum+r.t,0),
        medianMs:(times[79]+times[80])/2}))
}
