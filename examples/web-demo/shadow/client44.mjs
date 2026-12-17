// Injected in main.js. Only control samples cross the client-to-server boundary.
function createNetworkRace(){
    let sequence=0,ack=0,lastTick=0,localTick=0,nextInput=0,fire=0
    let history=[],latest=null,offsetD=0,offsetX=0,lastReceive=0,finished=false
    const dt=1/120
    function reset(){
        sequence=ack=lastTick=localTick=nextInput=fire=offsetD=offsetX=0
        history=[];latest=null;finished=false;lastReceive=performance.now()
    }
    // A held control must survive a slow render frame. Stop renewing on loss of focus.
    const renewal=setInterval(()=>{
        if(online&&!finished&&(mode==='race'||mode==='count')&&party.room?.phase==='racing'){
            if(document.hidden||party.open)transmit({axis:0,gas:0,brake:0,hand:false,nitro:false})
            else transmit(sample())
        }
    },50)
    addEventListener('pagehide',()=>clearInterval(renewal),{once:true})
    function sample(){
        if(document.hidden||party.open)return {axis:0,gas:0,brake:0,hand:false,nitro:false}
        const k=controls
        let axis=k.axis||0
        for(const key of k)if(key==='a'||key==='d')axis=key==='a'?-1:1
        return {axis,gas:k.has('w')?1:k.gas||0,brake:k.has('s')?1:k.brake||0,
            hand:k.has(' '),nitro:k.has('shift')}
    }
    function transmit(input){
        const now=performance.now()
        if(now<nextInput&&!fire)return
        if(party.input({...input,seq:sequence+1,fire}))sequence++
        nextInput=now+32
        fire=0
    }
    function predict(input){
        const k=Object.assign(new Set(),input)
        if(input.hand)k.add(' ')
        if(input.nitro)k.add('shift')
        driveCar(driver,k,dt)
        if(driver.distance>=laps*length){
            driver.distance=laps*length-.001
            driver.lapTimes.length=Math.min(laps-1,driver.lapTimes.length)
        }
    }
    function receive(m){
        if(!online||m.tick<=lastTick||m.seq<ack)return
        lastTick=m.tick;ack=m.seq;lastReceive=performance.now()
        for(const p of m.field){
            if(p.id===driver.id)continue
            const b=bots.find(b=>b.id===p.id)
            if(!b)continue
            b.power=p.power
            queuePose(b,p.pose,m.tick*1000/120,performance.now()-goAt)
        }
        if(!finished)latest=m
    }
    function reconcile(m){
        const d=driver.distance+offsetD,x=driver.x+offsetX
        Object.assign(driver,m.self)
        rank=driver.rank
        elapsed=m.tick*dt
        if(m.items&&items)items.sync(m)
        if(driver.finish){
            finished=true;partyPlace=rank
            film.record(driver,bots,elapsed,true)
            party.finish()
            if(sound)cues?.finish()
            film.finish(driver);driver.boost=false
            setMode('replay')
            return
        }
        // Re-run the unconfirmed tail once, without replaying audio or item commands.
        history=history.filter(h=>h.seq>m.seq&&h.tick>m.tick).slice(-24)
        const cue=driver.onCue
        driver.onCue=undefined
        try{for(const h of history)predict(h.input)}finally{driver.onCue=cue}
        localTick=m.tick+history.length
        history.forEach((h,i)=>h.tick=m.tick+i+1)
        offsetD=Math.abs(d-driver.distance)<6?d-driver.distance:0
        offsetX=Math.abs(x-driver.x)<2?x-driver.x:0
    }
    function step(){
        if(latest){const m=latest;latest=null;reconcile(m)}
        if(finished)return
        const input=sample()
        transmit(input)
        if(performance.now()-lastReceive>450&&localTick-lastTick>=48)return
        if(localTick>=Math.ceil((performance.now()-goAt)*.12)+2)return
        history.push({seq:sequence,tick:++localTick,input})
        if(history.length>48)history.shift()
        predict(input)
        elapsed=localTick*dt
        offsetD*=.86;offsetX*=.86
        interpolateField(dt,laps*length,elapsed)
        marks(driver);film.record(driver,bots,elapsed,false)
    }
    function render(draw){
        if(!online)return draw()
        const d=driver.distance,x=driver.x
        try{driver.distance+=offsetD;driver.x+=offsetX;return draw()}
        finally{driver.distance=d;driver.x=x}
    }
    function inventory(){
        const boxes=partyRows().flatMap(d=>[-5,0,5].map(x=>({d,x,ready:0})))
        const cars=[driver,...bots].map(car=>({car,kind:null})),shots=[]
        let time=0
        return {boxes,cars,shots,get time(){return time},
            launch(_,back){if(cars[0].kind!=null)fire=back?-1:1},
            sync(m){
                time=m.items.time
                boxes.forEach((b,i)=>b.ready=m.items.boxes[i])
                for(const entry of cars)entry.kind=m.field.find(f=>f.id===entry.car.id)?.kind??null
                const byId=new Map(shots.map(s=>[s.serial,s]))
                shots.splice(0,shots.length,...m.items.shots.map(s=>Object.assign(byId.get(s.serial)??{},s)))
            }
        }
    }
    function resume(seq){sequence=seq;history=[];fire=0}
    return {resume,reset,receive,step,render,inventory,count:()=>transmit(sample()),
        status:()=>({sequence,ack,lastTick,localTick,finished,rank,mode,distance:driver.distance})}
}
