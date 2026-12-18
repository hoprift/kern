// Deterministic client timing, not Internet latency. Run from a Kern checkout
// beside Racing. All sizes are UTF-8 application payloads before WS framing.
import assert from 'node:assert/strict'
import {encodeControls,playbackClock} from '../packages/engine-runtime/src/network60.ts'
import {queuePose,moveRemote} from '../../racing/remote-motion.js'
import {controlCadence} from '../../racing/network-prediction.js'

function race(modern){
 const cadence=controlCadence()
 let bytes=0,count=0,previous=-Infinity,pending,held
 const delay=[]
 for(let i=0;i<1200;i++){
  const now=i*1000/120
  const axis=[0,1,0,-1][Math.floor(i/61)%4]
  const input={axis,gas:1,brake:0,hand:false,nitro:false}
  if(axis!==held){pending=now;held=axis}
  if(modern?!cadence.due(input,now,0):now<previous+32)continue
  if(pending!==undefined){delay.push(now-pending);pending=undefined}
  assert.ok(!count||now-previous<150)
  previous=now
  cadence.sent(input,now)
  bytes+=Buffer.byteLength(encodeControls({...input,type:'input',race:1,seq:++count,fire:0},true))
 }
 assert.equal(delay.length,20)
 return {bytes,count,meanEdgeMs:delay.reduce((a,b)=>a+b)/delay.length,maxEdgeMs:Math.max(...delay)}
}
function timing(base,lead,variation){
 const clock=playbackClock(base,lead)
 let arrived=0,cursor=-Infinity,gaps=0,delay=0,count=0
 const queue=[]
 for(let stamp=0;stamp<30000;stamp+=50){
  arrived=Math.max(arrived,stamp+(stamp/50*37%101)*variation/100)
  queue.push({stamp,arrived})
 }
 let latest=0
 for(let t=0;t<30000;t+=5){
  while(queue.length&&queue[0].arrived<=t){
   const f=queue.shift()
   clock.observe(f.stamp,f.arrived)
   latest=f.stamp
  }
  const at=clock.sample(t)
  assert.ok(at>=cursor)
  cursor=at
  if(t<1000)continue
  delay+=t-at
  if(at>latest)gaps++
  count++
 }
 return {delay:delay/count,gaps,count}
}
console.log('racing',race(false),race(true))
for(const [game,base,lead] of [['racing',50,0],['shooter',55,4]]){
 for(const jitter of [0,20,60]){
  console.log(game,jitter,timing(base,0,jitter),timing(base,lead,jitter))
 }
}

// Compare the previous fixed exponential follow rate with actual movement.
function follow(){
 const car={d:0,x:0,yaw:0,lift:0}
 let old=0,samples=0,previous=0,current=0
 for(let t=0;t<10000;t+=10){
  if(t%50===0)queuePose(car,[t*.02,0,20,0,0,0,0,0,0,0],t,t)
  moveRemote(car,t,.01,1000,t/1000)
  old+=(Math.max(0,t-50)*.02-old)*(1-Math.exp(-.01*38))
  if(t<1000)continue
  samples++
  previous+=t-old/.02
  current+=t-car.d/.02
 }
 assert.ok(current<previous)
 console.log('racing follow ms',previous/samples,current/samples)
}
follow()
