import {readFileSync} from 'node:fs'
const adapter=readFileSync(new URL('./race42.mjs',import.meta.url),'utf8')

// Fail closed if Racing changes a boundary. Never serve a partially modified module.
function patch(source,edits){
    let code=source.replaceAll('\r\n','\n')
    for(const [from,to,replacement] of edits){
        const i=code.indexOf(from),j=to?code.indexOf(to,i+from.length):i+from.length
        if(i<0||j<0||code.lastIndexOf(from)!==i)throw Error('Racing-Adapter prüfen · '+from)
        code=code.slice(0,i)+replacement+code.slice(j)
    }
    return code
}
export function instrumentDriving(source){
    return patch(source,[
        ['function settleSlide(car)', 'function changeGear',`export function partyImpact(car,{dx,dv,back,hard,fresh=true}){
 const p=state(car)
 const d=Math.max(-length,car.distance-Math.sign(signedSpeed(car))*back)
 const event=new Float64Array([dx,dv,back,+!!hard,+!!fresh,...limits(d,car.x),length,+!!car.boost])
 if(!globalThis.kernRace.partyImpact(p,event))throw Error('Ungültiger Netzwerk-Kontakt')
 syncMotion(car,p)
 ;[car.distance,car.x,car.v,car.lateral]=p
 if(dx){car.rubUntil=car.time+.16;car.rubSide=-Math.sign(dx)}
 car.contact=true
 breakChain(car)
}
`],
        ['const turboThrust=11','function poweredDrive',''],
        [' const speed=rocket?', ' const [lo,hi]=limits(d,car.x)',` powerRow.set([car.power.kind,old,car.x,v,0,car.power.left,0,0,0,0,gas,brake])
 if(!globalThis.kernRace.raceItems(powerRow))throw Error('Ungültiger Item-Antrieb')
 const d=powerRow[1],speed=powerRow[3]
`],
        [' // A held brake',' const impact=car.air?',` const p=state(car)
 const curve=drivingTurn(distance+v*.085,x),oldSpeed=v,oldDistance=distance
 car.time+=dt
 for(const key of ['notice','slow','scrape','near'])car[key]=Math.max(0,(car[key]??0)-dt)
 const road=roadContact(distance,x,car.time)
 const [min,max]=limits(distance,x)
 const curbSide=!car.air&&road.curb?(x-min<max-x?-1:1):0
 const curbLoad=curbSide?MathUtils.smoothstep(.48-Math.min(x-min,max-x),0,.38):0
 if(curbSide&&curbSide!==car.curbSide)car.springSpeed+=Math.min(.95,.012*v+.06*Math.abs(lateral))
 car.curbSide=curbSide
 const upper=onDeck(distance,x),secret=dirt(distance)&&x< -1.6,bypass=divided(distance)&&x>9.5
 const sand=beach(distance,x)
 const pace=routePace(distance,x,car.time,upper,secret,sand&&!submerged(distance,x,car.time))
 const slope=grade(distance)+(x*layout.side>0?(deckHeight(distance+1)-deckHeight(distance-1))/2:0)
 p.set([input,w,s,+keys.has(' '),curve,slope,road.grip*(1-.09*curbLoad),road.drag+curbLoad*v*.013,road.pull,min,max,pace],24)
 p[38]=+keys.has('shift');p[48]=brakeSpeed(distance+v*.3,x);p[50]=+road.ice
 if(dt!==1/120||!globalThis.kernRace.raceMotion(p))throw Error('Ungültiger Fahrzustand')
 const gas=p[46],braking=p[47],hand=keys.has(' ')&&v>13&&!car.air
 if(hand&&!car.handbrake)car.onCue?.('hand')
 car.handbrake=hand
 car.wheelspin=damp(car.wheelspin,!car.air&&v<2&&keys.has(' ')&&p[12]>0?gas:0,10,dt)
 car.spin=(car.spin||0)+car.wheelspin*dt*25
 if(car.gear!==-1&&p[12]===-1)breakChain(car)
 syncMotion(car,p)
 ;[distance,x,v,lateral,yaw,,steer,slip]=p
 if(distance< -length){distance=-length;v=0}
 car.boost=!!p[45]
 car.contact=car.releaseTime===.24
 if(car.contact&&oldSpeed>12)car.scrape=.12
 const slide=Math.abs(slip)
 car.bodyRoll=damp(car.bodyRoll,car.air?0:curbSide*curbLoad*.048-p[44]*.034*spec.roll/spec.spring,spec.spring*.65,dt)
 car.pitch=damp(car.pitch,clamp((v-oldSpeed)/dt,-35,35)*.033/spec.spring,spec.spring*.56,dt)
`],
        [' for(const b of bots){\n  if(b.finish){',null,` const {grid,contacts}=gridStep(bots,car,elapsed,goal)
 for(const [i,b] of bots.entries()){
  if(b.finish){`],
        ['  b.reserve??=style', '  const upper=onDeck(old,b.x)',`  const old=b.d,a=wrap(old),spec=handling
  const row=grid.subarray(10+32*i,42+32*i)
  b.x=row[1];b.speed=row[2]
  ;[b.reserve,b.turbo,b.shift,b.slip,b.bodyRoll,b.yaw]=row.subarray(15,21)
  b.boost=!!row[29]
  if(row[30]){b.reaction='?!';b.reactionUntil=elapsed+.6}
  b.gear??=1
  if(!b.air)changeGear(b,b.speed)
`],
        ['  if(car.power){b.previousGap=', ' updateDraft(car,bots,dt)\n}', ' }\n'],
        ['\n updateDraft(car,bots,dt)\n}',null,'\n resolveContacts(car,bots,contacts,elapsed)\n}'],
    ])+'\n'+adapter
}
export function instrumentAction(source){
    return patch(source,[
        [' let time=0,pending=0',null,` let time=0,pending=0
 let rows=new Float64Array(0)
 let seed=driver.itemSeed??42
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)`],
        ['Math.random()*1.3',null,'random()*1.3'],
        ['Math.random()*100',null,'random()*100'],
        ['  for(let i=shots.length-1;', '   if(ball||u===1)',`  if(!shots.length)return
  if(rows.length!==12*shots.length)rows=new Float64Array(12*shots.length)
  shots.forEach((s,i)=>rows.set([s.kind,s.d,s.x,s.speed,s.lift??0,s.age,+!!s.back,s.dx],i*12))
  if(!globalThis.kernRace.raceItems(rows))throw Error('Ungültiges Item')
  for(let i=shots.length-1;i>=0;i--){
   const s=shots[i],ball=s.kind===1
   ;[,s.d,s.x,,,s.age,,,s.height,s.radius]=rows.subarray(12*i,12*i+10)
   const u=Math.min(1,s.age/.48)
   if(ball){
    const [lo,hi]=limits(s.d,s.x)
    if(s.x<lo||s.x>hi){s.x=Math.max(lo,Math.min(hi,s.x));s.dx*=-1}
   }
`]
    ])
}
export function instrumentPilot(source){
    return `const racePath='/__kern32/racing40.mjs'
const pilot=await (await import(/* @vite-ignore */ racePath)).connect()
`+patch(source,[
        ['  prepareItems(room.action)',null,'  pilot.reset(driver,{track:course.id,action:room.action,bots:bots.length,laps})\n  prepareItems(room.action)'],
        ["function startRace(){\n reset(mode!=='solo')",null,"function startRace(){\n reset(mode!=='solo')\n pilot.reset(driver,{track:course.id,action:useAction,bots:bots.length,laps})"],
        [' items=actionRace(driver,bots,',null,' driver.itemSeed=crypto.getRandomValues(new Uint32Array(1))[0]\n items=actionRace(driver,bots,'],
        ['function drive(dt){',null,'function drive(dt){\n pilot.begin(driver)'],
        ['  const steps=Math.ceil(dt*120)\n  for(let i=0;i<steps&&mode===\'race\';i++)drive(dt/steps)',null,
         "  pilot.frame(driver,dt,drive,()=>mode==='race')"],
        ['if(adaptive.available)drawFrame(now,render,mode)',null,
         "if(adaptive.available)drawFrame(now,mode==='race'?t=>pilot.render(driver,()=>render(t)):render,mode)"],
        ["function setupOpponents(){",null,`{
 const level=new URLSearchParams(location.search).get('opponents')
 if(['easy','medium','hard','none'].includes(level))difficulty=level
}
function setupOpponents(){`]
    ])
}
