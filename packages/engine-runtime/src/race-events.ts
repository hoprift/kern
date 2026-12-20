// RaceStage 7 and 120 Hz rival controller adapters. The keys identify rivals
// across changes in grid order, while the car object identifies one race.
type DriverKey = string | number
type Opponent = {i?: DriverKey, id?: DriverKey, finish?: unknown, gone?: boolean, power?: unknown, x:number}
type Rival = Opponent & {d:number, speed:number, air?:boolean, slideTicks?:number}
type Player = Opponent & {distance:number, v:number}
type Moment = {id:number, time:number, key:string, points:number}
type MomentDriver = Player & {
    moments?:Moment[], time:number, obstacleNearAt?:number, contact?:boolean,
    hit:number, scrape:number, rubUntil?:number, lapTimes:number[], draft:boolean,
    styleCue:string, styleAt:number
}
type History = {
    serial:number, lap:number, dirty:boolean, drafts:Map<DriverKey,number>,
    best:number, worst:number, gains:number, rank?:number, lateLead?:boolean
}
type DriftDriver = {
    driftPoints:number, switches:number, score:number, slideSide:number,
    switchAt:number, air:boolean, slip:number, v:number, styleCue:string,
    styleAt:number, time:number, nitro:number, wallGain?:number
}

// A switch only counts once the rear axle really slides the opposite way.
// The pending multiplier is banked with Kern's clean release, never on a hit.
export function updateDriftTransfer(c:DriftDriver,earned:number){
 if(!c.driftPoints){
  if(earned&&c.switches){
   const extra=Math.round(earned*c.switches*.5)
   c.score+=extra
   earned+=extra
  }
  c.switches=c.slideSide=c.switchAt=0
 }else if(!c.air&&Math.abs(c.slip)>.43&&c.v>12){
  const side=Math.sign(c.slip)
  if(!c.slideSide)c.slideSide=side
  if(c.slideSide!==side&&c.driftPoints-c.switchAt>=36){
   c.slideSide=side
   c.switchAt=c.driftPoints
   if(c.switches<2){
    c.switches++
    c.styleCue='switch'
    c.styleAt=c.time
   }
  }
 }
 return earned
}

// Use the wall clearance and per-rival pass cooldowns already validated by
// raceStage(7). Both offline play and the authoritative server run this step.
export function driftBonus(c:DriftDriver,kind:string){
 if(c.air||!c.driftPoints||Math.abs(c.slip)<=.24)return
 if(kind==='wall'){
  const amount=Math.min(8,100-c.nitro)
  if(amount<=0)return
  c.nitro+=amount
  c.wallGain=Math.round(amount)
 }else c.score+=150
 c.styleCue=kind
 c.styleAt=c.time
}

// Run alongside Kern scoring in solo play and on the party server. Only a
// short event history travels with the driver, never rival tracking state.
const races=new WeakMap<object,History>()
function award(c:MomentDriver,state:History,key:string,points=0){
    c.moments??=[]
    c.moments.push({id:++state.serial,time:c.time,key,points})
}
export function collectRaceMoments(c:MomentDriver,bots:readonly Rival[],p:Float64Array,keys:readonly DriverKey[]){
    let state=races.get(c)
    if(!state){
        state={serial:0,lap:0,dirty:false,drafts:new Map(),best:Infinity,worst:0,gains:0}
        races.set(c,state)
    }
    while(c.moments?.length&&c.moments[0].time<c.time-1.6)c.moments.shift()
    if(c.obstacleNearAt===c.time)award(c,state,'nearMiss')
    if(c.contact||c.hit||c.scrape||(c.rubUntil??-Infinity)>c.time){
        state.dirty=true
        state.drafts.clear()
    }
    if(c.lapTimes.length>state.lap){
        if(!state.dirty)award(c,state,'cleanLap')
        state.dirty=false
        state.lap=c.lapTimes.length
    }

    // Only credit the car whose wake was used. Kern requires a 5–32 m
    // gap, so retain that rival while the player pulls out to pass.
    let passes=0
    for(let i=0;i<bots.length;i++){
        const b=bots[i],key=keys[i]
        if(b.finish||b.gone||p[39+12*i]){
            state.drafts.delete(key)
            continue
        }
        const gap=b.d-c.distance
        if(c.draft&&gap>5&&gap<32&&Math.abs(c.x-b.x)<2.1&&!b.air&&b.speed>=18){
            state.drafts.set(key,c.time)
        }
        // Kern emitted a validated pass, including its per-rival cooldown.
        if(p[42+12*i]){
            passes++
            if(c.time-(state.drafts.get(key)??-Infinity)<1.8)award(c,state,'slingshot')
            state.drafts.delete(key)
        }
    }
    if(p[4]===3)award(c,state,'doublePass',p[5])

    // Exclude the starting grid and require actual overtakes, so a dropped
    // connection or simply starting at the back cannot trigger a comeback.
    if(c.time<3)return
    const rank=p[26]
    if(passes&&c.styleCue==='pass'&&c.styleAt===c.time)award(c,state,'driftPass')
    const remaining=p[9]-c.distance
    if(passes&&(state.rank??0)>1&&rank===1&&remaining>=0&&remaining<=200&&!state.lateLead){
        award(c,state,'lateLead')
        state.lateLead=true
    }
    state.rank=rank
    state.best=Math.min(state.best,rank)
    if(rank>state.worst&&rank>=state.best+2){
        state.worst=rank
        state.gains=0
    }
    state.gains+=passes
    if(passes&&state.worst>=state.best+2&&state.worst>=rank+2&&state.gains>=2){
        award(c,state,'comeback')
        state.worst=state.best=rank
        state.gains=0
    }
}

const standings=new WeakMap<object,{keys:DriverKey[],p:Float64Array}>()
// Rust stores overtakes and cooldowns by row. Keep those rows paired with
// their rivals, including after a reorder. Anonymous network views use fixed slots.
const rivalKey=(b:Pick<Opponent,"id"|"i">,i:number)=>b.i??b.id??i
export function racePacket(c:object,bots:readonly Pick<Opponent,"id"|"i">[]){
    const previous=standings.get(c)
    let same=previous?.keys.length===bots.length
    for(let i=0;same&&i<bots.length;i++)same=previous!.keys[i]===rivalKey(bots[i],i)
    if(same)return previous!

    const keys=bots.map(rivalKey),p=new Float64Array(32+12*bots.length)
    if(previous){
        const old=previous.p
        p.set(old.subarray(0,32))
        // Last overtake and the pending photo finish refer to one-based rows.
        for(const k of [22,24])if(old[k])p[k]=1+keys.indexOf(previous.keys[old[k]-1])
        keys.forEach((key,i)=>{
            const j=previous.keys.indexOf(key)
            if(j>=0){
                p[40+12*i]=old[40+12*j]
                p[41+12*i]=old[41+12*j]
            }
        })
    }
    const result={keys,p}
    standings.set(c,result)
    return result
}

// Choose a line from the same pre-tick snapshot Kern uses. The physics step
// still limits lateral velocity, braking, acceleration and contact impulses.
const dt=1/120
const gap=(d:number,lap:number)=>d-Math.round(d/lap)*lap

export function planRaceDuel(row:Float64Array,bot:Rival,field:readonly Rival[],player:Player,lap:number,goal:number){
 const [d,x,speed,style,,start,bend,ahead,,plan,lo,hi]=row
 const aggressive=style===0,technician=style===1,risk=style===2,tactician=style===3,drifter=style===4
 const clear=!row[21]&&row[28]&&!row[27]&&!row[13]
 const apex=-Math.sign(Math.abs(bend)>.004?bend:ahead)
 if(d-start<90||!clear||speed<22){bot.slideTicks=0;return}

 // Hold the slide through a sustained bend and earn one short exit burst.
 // Don't bank charge across junctions, hazards, jumps or a failed drift.
 if(drifter){
  if(Math.abs(bend)>.009&&speed>31){
   bot.slideTicks=(bot.slideTicks||0)+1
   row[18]+=(apex*.37-row[18])*.05
  }else{
   if((bot.slideTicks??0)>=60&&Math.abs(row[18])>.17&&Math.abs(bend)<.009)
    row[16]=Math.max(row[16],.48)
   bot.slideTicks=0
  }
 }

 // Estimate free corridors to either side. An occupied lane or a car
 // alongside always has priority over the faster inside line.
 let nearest=40,rival,left=lo+.65,right=hi-.65
 for(let i=0;i<=field.length;i++){
  const other=i===field.length?player:field[i]
  if(other===bot||other.finish||other.gone||other.power)continue
  const delta=gap(("d" in other?other.d:other.distance)-d,lap)
  if(Math.abs(delta)<6)return
  if(delta<0||delta>=nearest)continue
  nearest=delta;rival=other
 }
 if(!rival)return
 const target=rival.x,velocity="speed" in rival?rival.speed:rival.v
 const space=risk?2.9:technician?3.7:3.25
 const a=target-space,b=target+space
 for(let i=0;i<=field.length;i++){
  const other=i===field.length?player:field[i]
  if(other===bot||other.finish||other.gone)continue
  const delta=gap(("d" in other?other.d:other.distance)-d,lap)
  if(delta< -10||delta>nearest+9)continue
  if(Math.abs(other.x-a)<2.65)left=Infinity
  if(Math.abs(other.x-b)<2.65)right=-Infinity
 }
 const canLeft=a>=left&&a<=hi-.65,canRight=b<=right&&b>=lo+.65
 if(!canLeft&&!canRight)return
 const inside=aggressive&&apex&&nearest>16
 const chooseLeft=inside?apex<0:x===target?target>0:x<target
 const lane=canLeft&&(!canRight||chooseLeft)?a:b
 // Avoid cutting through the rival's path when already closing rapidly.
 const closing=Math.max(0,speed-velocity)
 if((nearest-5)*5<closing*Math.abs(lane-x))return
 if(!technician||nearest<24){
  row[21]=1
  row[22]=lane
 }

 // Use part of the existing tank to pass another bot. Kern already handles
 // attacks on the player and the final straight. Reserve a sprint for later.
 const bank=tactician?1.8:risk?0:.55
 if(goal-d>430&&row[15]>bank+dt&&row[16]<=0&&Math.abs(bend)<.004&&
    Math.abs(ahead)<.006&&plan>speed-1&&Math.abs(x-target)>2.5&&nearest<28&&
    rival!==player){
  row[15]-=dt
  row[16]=dt
 }
}
