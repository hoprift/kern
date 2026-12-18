// Localhost only. Run once per server version in a fresh Node process.
import {createServer} from 'node:http'
import {WebSocket} from '../../racing/node_modules/ws/wrapper.mjs'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {spawn,execFileSync} from 'node:child_process'
import {monitorEventLoopDelay} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
const [game,version,rooms]=process.argv.slice(2)
const racing=game==='racing',base=version==='69',n=Number(rooms)
assert.ok(['69','70'].includes(version)&&['racing','shooter'].includes(game))
assert.ok(Number.isInteger(n)&&n>=1&&n<=(racing?16:64))
const origin='http://127.0.0.1:19870',clients=[],hosts=[],samples=[]
const now=()=>performance.now()
let app,child,failed
function usage(){
 if(racing){
  const u=process.cpuUsage()
  return {cpu:(u.system+u.user)/1000,rss:process.memoryUsage().rss}
 }
 if(process.platform!=='win32')return {}
 const cmd='$p=Get-Process -Id '+child.pid+';@{cpu=$p.TotalProcessorTime.TotalMilliseconds;rss=$p.WorkingSet64}|ConvertTo-Json -Compress'
 return JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{encoding:'utf8'}))
}
async function until(fn){
 const end=now()+30000
 while(!fn()){
  if(failed)throw failed
  if(now()>end)throw Error('Timeout '+fn)
  await wait(5)
 }
}
// Isolate the simulation at maximum occupancy from the public gateway's
// per-address ticket budget. This test server binds only to loopback.
async function localRaces(){
 const {installParty}=await import(base?'../.engine/phase70/racing/server/party.mjs':'../../racing/server/party.mjs')
 const http=createServer()
 const stop=installParty(http,{admit:req=>req.socket.remoteAddress==='127.0.0.1'})
 http.listen(0,'127.0.0.1')
 await once(http,'listening')
 return {
  connect:()=>new WebSocket('ws://127.0.0.1:'+http.address().port+'/party-ws'),
  health:stop.stats,
  close:()=>{stop();http.close()}
 }
}
async function join(code){
 const ws=racing?await app.connect():new WebSocket(origin.replace('http','ws')+'/party-ws',{origin})
 const c={ws,seq:0,tick:0,sent:new Map(),send:m=>ws.send(JSON.stringify(m))}
 clients.push(c)
 ws.on('error',e=>failed=e)
 ws.on('message',raw=>{
  const m=JSON.parse(raw)
  if(m.type==='error')failed=Error(m.message)
  if(m.type==='welcome'||m.type==='state')c.code=m.code
  if(m.type==='room'||m.type==='state'){
   c.state=m
   if(m.phase==='loading'&&!c.loaded){c.loaded=true;c.send({type:'ready',race:m.race})}
  }
  if(m.type==='frame')c.tick=m.tick
  if(m.type==='frame'||m.type==='ack'){
   const t=c.sent.get(m.seq)
   if(t!==undefined){
    samples.push(now()-t)
    c.sent.delete(m.seq)
   }
  }
 })
 await once(ws,'open')
 c.send({type:code?'join':'create',code,name:'P'+clients.length,track:'alpine',laps:1,action:true})
 await until(()=>c.code&&c.state)
 return c
}
try{
 if(racing){
  const server=await import(base?'../.engine/phase70/racing/server/tests/probe.mjs':'../../racing/server/tests/probe.mjs')
  app=n>4?await localRaces():await server.start({log:()=>{}})
 }else{
  const path=resolve('.engine/phase70',base?'baseline.exe':'shooter/backend/target/release/riptide-party.exe')
  child=spawn(path,[],{env:{...process.env,BIND_HOST:'127.0.0.1',PORT:'19870',RIPTIDE_ORIGIN:origin},stdio:['ignore','pipe','inherit']})
  child.once('exit',()=>failed=Error('server exited'))
  await once(child.stdout,'data')
 }
 for(let i=0;i<n;i++){
  const h=await join()
  hosts.push(h)
  await join(h.code)
  if(racing)await join(h.code)
 }
 for(const c of clients)c.send({type:racing?'lobbyReady':'ready',race:0,ready:true})
 await until(()=>hosts.every(h=>h.state.players.length===(racing?3:2)&&h.state.players.every(p=>racing?p.lobbyReady:p.ready)))
 const start=now()
 for(const h of hosts)h.send({type:'start'})
 await until(()=>clients.every(c=>racing?c.tick>0:c.state.phase==='live'))
 const startup=now()-start
 const loop=monitorEventLoopDelay({resolution:1})
 loop.enable()
 const cpu=usage(),begin=now()
 for(let i=0;i<120;i++){
  for(const c of clients){
   c.sent.set(++c.seq,now())
   c.send(racing?['i1',1,c.seq,0,1,0,false,false,0]:
    ['p2',1,c.seq,1,i*50,0,0,0,0,0,[[.01,0,0,4],.01,.01,.01,.01],0,0,0,'rock',1,0,0,0,0,0,null,null,null])
  }
  await wait(Math.max(1,begin+(i+1)*50-now()))
 }
 await until(()=>clients.every(c=>!c.sent.has(120)))
 const elapsed=now()-begin
 loop.disable()
 const used=usage()
 samples.sort((a,b)=>a-b)
 const pct=q=>samples[Math.ceil(samples.length*q)-1]
 assert.ok(!failed&&clients.every(c=>c.ws.readyState===1))
 const health=racing?await app.health():null
 console.log(JSON.stringify({game,version,rooms:n,clients:clients.length,startup,elapsed,sent:120*clients.length,acks:samples.length,median:pct(.5),p95:pct(.95),p99:pct(.99),hz:health?.hz,cpuMs:used.cpu-cpu.cpu,rssMB:used.rss/1048576,loop95:loop.percentile(95)/1e6}))
}finally{
 for(const c of clients)if(c.ws.readyState===1){c.send({type:'leave'});c.ws.close(1000)}
 await wait(250)
 if(app&&!failed&&clients.length===n*3){
  for(let i=0;i<20&&(await app.health()).rooms;i++)await wait(100)
  assert.equal((await app.health()).rooms,0)
 }
 if(app)await app.close(0)
 child?.kill()
}
