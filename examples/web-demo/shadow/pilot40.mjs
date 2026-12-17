import {drive} from './road.mjs'

const dt=1/120
export const tracks=['alpine','coast2','mesa','port','sakura','lava','hawaii','savanna','moon','vegas','rio']
export const garage=['coupe','muscle','rally','roadster','pickup','hyper','safari','surf']
const fields=['distance','x','v','lateral','yaw','yawRate','steer','slip','lift']
const slots=[0,1,2,3,4,5,6,7,39]
const tuning=['accel','brake','top','grip','response','drift','rough','aero','nitroTop']

// The original car owns scoring, audio, laps and all other single-fire effects.
// Restore its exact kinematics before each reference tick. Only publish validated
// WASM output, never feed displayed/interpolated coordinates back into either path.
export function createPilot({road,surfaces,specials,queries,kern,driver,notify=()=>{}}){
    let owner,packet,reference,previous,current,accumulator=0
    let rows,observers,views
    let report={authority:'racing',reason:'idle',ticks:0}
    const snapshot=c=>fields.map(k=>c[k])
    function write(c,values){
        for(let i=0;i<fields.length;i++)c[fields[i]]=values[i]
    }
    function fallback(reason){
        if(reference&&owner)write(owner,reference)
        reference=previous=current=undefined
        report.authority='racing'
        report.reason=reason
        notify(reason,report)
    }
    function reset(c,{online,action,bots,laps}){
        owner=undefined
        reference=previous=current=undefined
        accumulator=0
        report={authority:'racing',reason:'excluded',ticks:0,published:0,maxM:0,maxSpeed:0,finish:false}
        rows=observers=views=undefined
        if(online||action||![0,5].includes(bots)||laps!==1||!tracks.includes(road.course.id)||!garage.includes(c.type)){
            notify('excluded')
            return
        }
        try{
            const base=driver.newDriver(c.type)
            if(!kern||!Number.isFinite(road.length)||road.length<=0||
                tuning.some(k=>!Number.isFinite(c.spec[k])||c.spec[k]!==base.spec[k])||
                fields.some(k=>c[k]!==base[k])||c.nitro!==base.nitro||c.turbo!==0||c.time!==0||c.lapTimes.length||c.gear!==1||c.air||c.power)
                return fallback('initial')
            packet=new Float64Array(80)
            packet[12]=1
            packet.set(tuning.slice(0,8).map(k=>c.spec[k]),16)
            packet.set([c.nitro,c.spec.nitroTop],36)
            owner=c
            Object.assign(report,{track:road.course.id,type:c.type,bots,trafficTicks:0,rear:0,side:0,draft:0})
            current=previous=snapshot(c)
            report.authority='kern'
            report.reason=null
            notify('kern')
        }catch{fallback('initial')}
    }
    function tick(c,keys,delta){
        if(c!==owner||(report.authority!=='kern'&&report.reason!=='manual'))return driver.driveCar(c,keys,delta)
        if(reference)write(c,reference)
        // Collectibles and launch rewards belong to the game. Read them
        // before the tick so a pickup never applies twice.
        packet[15]=c.turbo
        packet[36]=c.nitro
        const before=packet[0]
        // This is the only call with side effects, even on a failed comparison.
        driver.driveCar(c,keys,delta)
        reference=snapshot(c)
        report.ticks++
        try{
            if(delta!==dt||road.course.id!==report.track||c.type!==report.type||c.power)return fallback('context')
            let x=keys.axis||0
            for(const k of keys)if(k==='a'||k==='d')x=k==='d'?1:-1
            const input={x,gas:keys.has('w')?1:keys.gas||0,brake:keys.has('s')?1:keys.brake||0,nitro:keys.has('shift')}
            // Sample moving scenery on the same fixed-step clock as Racing.
            // Multiplication rounds differently at the train's opening tick.
            drive(road,surfaces,specials,queries,kern,packet,input,+keys.has(' '),report.ticks-1,c.time)
            const next=slots.map(i=>packet[i])
            if(!packet.every(Number.isFinite)||!reference.every(Number.isFinite))return fallback('invalid')
            const error=Math.hypot(next[0]-c.distance,next[1]-c.x,next[8]-c.lift)
            report.maxM=Math.max(report.maxM,error)
            report.maxSpeed=Math.max(report.maxSpeed,Math.abs(next[2]-c.v))
            const finish=packet[0]>=road.length
            if(finish!==Boolean(c.lapTimes.length)||finish&&Math.abs(driver.finishTime(c.time,dt,packet[0],road.length,before)-c.lapTimes[0])>1e-6)
                return fallback('lap')
            if(error>.001||next.some((v,i)=>Math.abs(v-reference[i])>.001)||packet[12]!==c.gear||!!packet[41]!==!!c.air)
            {
                report.difference=Object.fromEntries(fields.map((key,i)=>[key,next[i]-reference[i]]))
                report.difference.gear=packet[12]-c.gear
                report.difference.air=packet[41]-Number(c.air)
                report.at={distance:c.distance,speed:c.v,contact:!!c.contact,handbrake:!!c.handbrake}
                return fallback('drift')
            }
            previous=current
            current=next
            if(report.authority==='kern'){
                write(c,current)
                report.published++
            }
            report.finish=finish
        }catch{fallback('simulation')}
    }
    function advanceBots(bots,c,elapsed,delta,goal){
        if(c!==owner||!current)return driver.advanceBots(bots,c,elapsed,delta,goal)
        if(bots.length!==report.bots||delta!==dt||goal!==road.length||
            (observers&&observers.some((o,i)=>o.target!==bots[i]))){
            fallback('context')
            return driver.advanceBots(bots,c,elapsed,delta,goal)
        }
        if(!bots.length)return driver.advanceBots(bots,c,elapsed,delta,goal)
        // The game advances its AI exactly once. previousGap is written after
        // each AI move, immediately before the game's contact response.
        if(!rows){
            rows=new Float64Array(16*bots.length)
            observers=bots.map((target,i)=>{
                const row=rows.subarray(16*i,16*i+16)
                const view=new Proxy(target,{set(b,key,value){
                    if(key==='previousGap'&&value!==undefined){
                        row[0]=b.d;row[1]=b.x;row[2]=b.speed;row[3]=b.lift
                        row[7]=+!!b.air;row[8]=1
                    }
                    b[key]=value
                    return true
                }})
                return {target,row,view}
            })
            views=observers.map(o=>o.view)
        }
        for(const {target,row} of observers){
            row[4]=target.x;row[9]=target.d;row[8]=0
        }
        write(c,reference)
        driver.advanceBots(views,c,elapsed,delta,goal)
        reference=snapshot(c)
        try{
            for(const {target,row} of observers){
                if(!row[8]&&!target.finish)return fallback('context')
                if(row[8])row.set(road.limits(row[0],row[1]),5)
            }
            packet.set(road.limits(packet[0],packet[1]),33)
            if(!kern.traffic(packet,rows,road.length)||!packet.every(Number.isFinite)||!rows.every(Number.isFinite))
                return fallback('invalid')
            report.trafficTicks++
            for(const {target,row} of observers){
                if(!row[8])continue
                if(row[13]===1)report.rear++
                if(row[13]===2)report.side++
                if(Math.hypot(row[14]-target.d,row[15]-target.x)>.001){
                    report.opponent={id:target.i,d:row[14]-target.d,x:row[15]-target.x}
                    return fallback('traffic')
                }
            }
            const next=slots.map(i=>packet[i])
            const error=Math.hypot(next[0]-c.distance,next[1]-c.x,next[8]-c.lift)
            report.maxM=Math.max(report.maxM,error)
            report.maxSpeed=Math.max(report.maxSpeed,Math.abs(next[2]-c.v))
            if(packet[79]>.04)report.draft++
            if(error>.001||next.some((v,i)=>Math.abs(v-reference[i])>.001)||Math.abs(packet[79]-c.tow)>.001){
                report.at={distance:c.distance,speed:c.v,contact:!!c.contact,hit:c.hit,tow:c.tow,expected:packet[79]}
                report.difference=Object.fromEntries(fields.map((key,i)=>[key,next[i]-reference[i]]))
                report.difference.tow=packet[79]-c.tow
                return fallback('traffic')
            }
            current=next
            if(report.authority==='kern')write(c,current)
        }catch{fallback('simulation')}
    }
    function frame(c,seconds,step,running){
        if(c!==owner){
            const n=Math.ceil(seconds*120)
            for(let i=0;i<n&&running();i++)step(seconds/n)
            return
        }
        accumulator+=seconds
        while(accumulator+1e-10>=dt&&running()){
            accumulator=Math.max(0,accumulator-dt)
            step(dt)
        }
    }
    function render(c,draw){
        if(c!==owner||report.authority!=='kern'||!current||!previous)return draw()
        const mix=Math.min(1,accumulator/dt)
        const saved=snapshot(c)
        try{
            write(c,current.map((v,i)=>previous[i]+mix*(v-previous[i])))
            return draw()
        }finally{write(c,saved)}
    }
    function stop(){
        if(report.authority!=='kern'||report.finish)return
        if(reference)write(owner,reference)
        report.authority='racing'
        report.reason='manual'
        notify('manual')
    }
    function resume(){
        if(report.reason!=='manual'||report.finish)return
        report.authority='kern'
        report.reason=null
        notify('kern')
    }
    return {reset,tick,advanceBots,frame,render,stop,resume,status:()=>structuredClone(report)}
}
