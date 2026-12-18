// Compare repeated runs of graphics-bench. Never mix adapters, profiles or scenes.
import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'

function read(file,archive){
 const rows=readFileSync(file,'utf8').split(/\r?\n/).filter(s=>s.startsWith('{')).map(s=>JSON.parse(s))
 const groups=new Map()
 for(const row of rows){
  if(archive&&(process.env.KERN_MAP_AB==='1'?(row.force?'64':'0'):row.archive)!==archive)continue
  const key=[row.game,row.profile,row.action?'active':'idle'].join('/')
  if(!groups.has(key))groups.set(key,[])
  assert.ok(row.adapter&&row.samples>=30&&!row.disjoint&&!row.errors.length&&row.frames>=60,key)
  groups.get(key).push(row)
 }
 assert.ok(groups.size,'No measurements')
 return groups
}
function median(rows,k){
 const a=rows.map(row=>row[k]).sort((a,b)=>a-b)
 assert.ok(a.every(n=>Number.isFinite(n)&&n>0),k)
 return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2
}
const files=process.argv.slice(2)
assert.ok(files.length===1||files.length===2,'Expected a paired log or two separate logs')
const [before,after]=files.length===1?[read(files[0],process.env.KERN_REFERENCE==='66'?'66':process.env.KERN_REFERENCE==='65'?'65':'64'),read(files[0],'0')]:files.map(f=>read(f))
assert.deepEqual(new Set(before.keys()),new Set(after.keys()))
for(const [key,base] of before){
 const now=after.get(key)
 assert.ok(base.length>=3&&base.length===now.length,'Need at least three matched runs for '+key)
 for(const row of [...base,...now]){
  assert.equal(row.variant||'',base[0].variant||'','Different render variants')
  assert.equal(row.adapter,base[0].adapter)
  assert.deepEqual(row.size,base[0].size)
  if(row.game==='racing'){
   assert.equal(!!row.fixed,!!base[0].fixed,'Different grid modes')
   assert.equal(row.race?.bots,base[0].race?.bots,'Different opponent counts')
   if(row.action)assert.ok(Math.abs(row.race.ticks-1080)<60,'Unmatched race segments')
  }
 }
 const result={key,runs:base.length}
 let regression=false
 for(const k of ['fps','oneLow','cpuMs','cpu95','gpuMs','p95','calls']){
  const a=median(base,k),b=median(now,k)
  if((k==='fps'&&b<a*.95)||(k==='oneLow'&&b<a*.85))regression=true
  result[k]=[a,b,100*(b/a-1)].map(n=>Number(n.toFixed(3)))
 }
 const noisy=[base,now].some(rows=>rows.some(r=>Math.abs(r.fps/median(rows,'fps')-1)>.15))
 result.status=noisy?'REPEAT':regression?'REGRESSION':'OK'
 console.log(JSON.stringify(result))
 if(result.status!=='OK')process.exitCode=1
}
