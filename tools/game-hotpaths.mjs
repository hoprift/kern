import assert from 'node:assert/strict'
import {Scene,Ray,Vector3} from '../../shooter/node_modules/three/build/three.module.js'
const cases=[]
for(const dir of ['../.engine/phase64','../..']){
 const route=await import(dir+'/racing/route.js')
 const {driveCar,advanceBots,newDriver,loadCourse,styles}=await import(dir+'/racing/driving.js')
 loadCourse(route.courses.find(c=>c.id==='alpine'))
 const keys=new Set(['w'])
 let car,bots
 const {createHolograms}=await import(dir+'/shooter/training.js')
 const {createSight}=await import(dir+'/shooter/sight.js')
 const actors=createHolograms(new Scene(),Array.from({length:20},(_,i)=>[(i-10)*2,0]))
 const sight=createSight([],new Scene())
 const ray=new Ray(new Vector3(0,1.2,5),new Vector3(0,0,-1))
 cases.push({
  race(i){
   if(i%240===0){
    car=Object.assign(newDriver(),{v:37,gear:3,distance:60})
    bots=styles.map((style,i)=>({i,style,d:69+7*i,x:i%2?4:-4,speed:31,lift:0,difficulty:'medium'}))
   }
   driveCar(car,keys,1/120)
   advanceBots(bots,car,car.time,1/120,2*route.length)
   return bots.reduce((s,b)=>s+b.d+b.x+b.speed,car.distance)
  },
  turn(i){return route.turn(i*.173)},
  sight(i){ray.origin.x=(i%40)-20;return Number(!!sight.trace(ray,null,actors).victim)}
 })
}
for(const key of ['turn','race','sight']){
 const results=[[],[]],iterations=key==='turn'?50000:key==='race'?960:10000
 for(let round=0;round<10;round++){
  const sums=[]
  for(const index of round%2?[1,0]:[0,1]){
   const fn=cases[index][key]
   let sum=0
   const start=performance.now()
   for(let i=0;i<iterations;i++)sum+=fn(i)
   const us=(performance.now()-start)*1000/iterations
   if(round)results[index].push(us)
   sums[index]=sum
  }
  assert.equal(...sums)
 }
 const [old,current]=results.map(a=>a.sort((x,y)=>x-y)[4])
 console.log({key,old,current,percent:100*(current/old-1)})
}
