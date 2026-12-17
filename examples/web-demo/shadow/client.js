// Classic script, local test server only. Never hand a live game object to a worker.
;(() => {
    const game=document.currentScript.dataset.game
    let worker, timer, owner, pending=0, generation=0, serial=0
    let report={game,status:'off'}, overhead=0
    let activeBots, impacts=[]
    function traffic(sample,bots){
        if(!sample||!worker)return
        try{
            if(bots.length>16)return stop('unsupported-traffic')
            sample.impacts=impacts
            impacts=[]
            sample.bots=bots.map(b=>[0,0,0,0,b.x,0,0,0,0,b.d])
            activeBots=new Map(bots.map((b,i)=>[b,sample.bots[i]]))
        }catch{stop('traffic-error')}
    }
    function bot(b){
        const row=activeBots?.get(b)
        if(row)try{
            row[0]=b.d;row[1]=b.x;row[2]=b.speed;row[3]=b.lift||0
            row[7]=+!!b.air;row[8]=1
        }catch{stop('traffic-error')}
    }
    function impact(e,boost){
        if(!worker||report.status==='loading')return
        if(impacts.length>=64)return stop('overload')
        impacts.push({dx:e.dx,dv:e.dv,back:e.back,hard:e.hard,fresh:e.fresh,boost:+!!boost})
    }
    const stop=(reason='off')=>{
        clearTimeout(timer)
        worker?.terminate()
        worker=owner=undefined
        activeBots=previous=undefined
        impacts=[]
        pending=0
        report={...report,status:reason}
    }
    function start(){
        stop()
        report={game,status:'loading',samples:0}
        overhead=0
        try{
            const w=worker=new Worker('/__kern32/worker.js?'+game,{type:'module'})
            timer=setTimeout(()=>stop('timeout'),30000)
            w.onerror=event=>{event.preventDefault();if(worker===w)stop('worker-error')}
            w.onmessageerror=()=>{if(worker===w)stop('message-error')}
            w.onmessage=({data})=>{
                if(worker!==w)return
                if(data.error){console.warn('Kern',data.error);stop('simulation-error');return}
                if(data.ready){clearTimeout(timer);report={game,status:'ready',version:data.ready};return}
                pending--
                if(data.generation!==generation)return
                report={game,status:'running',...data}
                if(data.samples===1 || data.samples%240===0)console.info('Kern',report)
            }
        }catch{stop('unavailable')}
    }
    function racing(car,road){
        const {p,angle}=road(car.distance,car.x)
        return {p:[p.x,p.y,p.z],angle,speed:car.v,distance:car.distance,lateral:car.x,
            reverse:car.gear===-1,air:!!car.air,drift:car.driftPoints>0,boost:!!car.boost}
    }
    let previous
    function shooter(actor){
        const {position:p,velocity:v}=actor
        return {p:[p.x,p.y,p.z],speed:Math.hypot(v.x,v.z),grounded:actor.grounded,
            sprint:actor.sprinting,slide:!!actor.slide,mantle:!!actor.mantle,
            crouch:actor.crouch>0.25,silent:actor.silent,air:!actor.grounded}
    }
    function collisionSnapshot(boxes){
        const result=new Float32Array(boxes.length*7)
        boxes.forEach(({min:a,max:b},i)=>{
            result.set([(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,
                (b.x-a.x)/2,(b.y-a.y)/2,(b.z-a.z)/2,0],7*i)
        })
        return result
    }
    function before(actor,keys,dt,context,extra,yaw,aim){
        if(!worker||report.status==='loading'||!(dt>0))return
        const begin=performance.now()
        try{
            if(pending>=64){stop('overload');return}
            const from=game==='shooter'?shooter(actor):racing(actor,extra)
            const reset=actor!==owner || (game==='shooter'&&previous &&
                Math.hypot(...from.p.map((p,i)=>p-previous[i]))>1)
            if(reset){owner=actor;generation++;serial=0;overhead=0}
            if(game==='shooter'){
                const has=(...codes)=>codes.some(k=>keys.has(k))
                const input={x:+has('KeyD')-has('KeyA'),y:+has('KeyW')-has('KeyS'),
                    actions:(has('Space')?2:0)|(has('ShiftLeft','ShiftRight')?4:0)|
                        (has('KeyC','ControlLeft','ControlRight')?8:0)}
                return {game,generation,reset,serial:++serial,dt,context,begin,from,yaw,aim,input,silent:has('KeyG'),
                    boxes:reset?collisionSnapshot(extra):undefined,at:performance.now()}
            }
            let x=keys.axis||0
            for(const k of keys)if(k==='a'||k==='d')x=k==='d'?1:-1
            const gas=keys.has('w')?1:keys.gas||0, brake=keys.has('s')?1:keys.brake||0
            const spec=actor.spec
            const initial=reset?[actor.distance,actor.x,actor.v,actor.lateral,actor.yaw,actor.yawRate,
                actor.steer,actor.slip,actor.transfer,actor.lock||0,actor.kick,actor.driftDir,
                actor.gear,actor.shift,+actor.brakeHeld,actor.turbo,
                spec.accel,spec.brake,spec.top,spec.grip,spec.response,spec.drift,spec.rough,spec.aero]:undefined
            return {game,generation,reset,serial:++serial,dt,context,begin,
                from,initial,flight:reset?[actor.nitro,spec.nitroTop,0,actor.lift,actor.vertical||0,+actor.air]:undefined,
                input:{x,gas,brake,nitro:keys.has('shift'),actions:+keys.has(' ')},at:performance.now()}
        }catch{stop('capture-error')}
    }
    function after(sample,actor,extra){
        activeBots=undefined
        if(!sample||!worker)return
        const end=performance.now()
        try{
            sample.legacyMs=end-sample.at
            sample.to=game==='shooter'?shooter(actor):racing(actor,extra)
            previous=sample.to.p
            worker.postMessage(sample,sample.boxes?[sample.boxes.buffer]:[])
            pending++
            overhead+=sample.at-sample.begin+performance.now()-end
        }catch{stop('capture-error')}
    }
    globalThis.kernProbe=Object.freeze({start,stop:()=>stop(),before,after,traffic,bot,impact,
        report:()=>structuredClone({...report,pending,overheadMs:overhead})})
    addEventListener('pagehide',()=>stop())
    if(new URLSearchParams(location.search).get('kern')==='1')start()
})()
