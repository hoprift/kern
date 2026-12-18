// Compare runs only within the same game and occupancy.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const groups=new Map()
for(const path of process.argv.slice(2)){
 for(const line of readFileSync(path,'utf8').split(/\r?\n/)){
  if(!line.startsWith('{'))continue
  const row=JSON.parse(line)
  assert.ok(['shooter','racing'].includes(row.game)&&['69','70'].includes(row.version))
  assert.equal(row.sent,120*row.clients)
  assert.ok(row.elapsed>=5900&&row.acks>0&&row.acks<=row.sent)
  const key=[row.game,row.rooms,row.clients].join('/')
  if(!groups.has(key))groups.set(key,{69:[],70:[]})
  groups.get(key)[row.version].push(row)
 }
}
assert.ok(groups.size,'Pass one or more JSONL logs from server-load.mjs')
for(const [key,runs] of groups){
 const n=runs[69].length
 assert.ok(n>0&&n===runs[70].length,'Unpaired runs for '+key)
 const output={key,n}
 for(const metric of ['median','p95','p99','cpuMs','rssMB','hz','acks','sent','elapsed']){
  const medians=[69,70].map(version=>{
   const values=runs[version].map(r=>r[metric]).sort((a,b)=>a-b)
   if(!values.every(Number.isFinite))return null
   return (values[Math.floor(n/2)]+values[Math.floor((n-1)/2)])/2
  })
  if(medians.every(Number.isFinite))output[metric]=medians.map(v=>+v.toFixed(3))
 }
 output.confirmed=[69,70].map(v=>runs[v].reduce((sum,r)=>sum+r.acks,0))
 console.log(JSON.stringify(output))
}
