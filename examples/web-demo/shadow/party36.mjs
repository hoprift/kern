// Two isolated Edge contexts. Only loopback sockets to test-owned processes.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium} from '../../../../shooter/node_modules/playwright/index.mjs'
import {serve} from './server.mjs'

const host='127.0.0.1'
async function party(game){
    const racing=game==='racing'
    const stress=process.argv.includes('--stress')
    const count=racing&&stress?3:2
    const exe=fileURLToPath(new URL('../../../.engine/party36/debug/'+(racing?'apex':'riptide')+'-party.exe',import.meta.url))
    const reservation=createServer().listen(0,host)
    await once(reservation,'listening')
    const {port}=reservation.address()
    await new Promise(resolve=>reservation.close(resolve))
    const backend=spawn(exe,[],{windowsHide:true,stdio:['ignore','inherit','inherit'],env:{...process.env,BIND_HOST:host,PORT:String(port)}})
    let browser,server
    try{
        await once(backend,'spawn')
        for(let i=0;;i++){
            assert.ok(backend.exitCode===null&&i<100,'Local server unavailable')
            try{if((await fetch('http://'+host+':'+port+'/health')).ok)break}catch{}
            await delay(100)
        }
        server=await serve(game)
        const origin=server.resolvedUrls.local[0]
        browser=await chromium.launch({executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
            headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']})
        const pages=[]
        for(let seat=0;seat<count;seat++){
            const page=await browser.newPage()
            pages.push(page)
            page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,240))})
            await page.goto(origin+'__kern32/party.html')
            await page.evaluate(()=>kernProbe.start())
            await page.waitForFunction(()=>kernProbe.report().status==='ready')
            const code=seat?await pages[0].evaluate(()=>session.code):null
            await page.evaluate(async({seat,port,code,racing,stress,count})=>{
                const socket=new WebSocket('ws://127.0.0.1:'+port+'/party-ws')
                const send=data=>socket.send(JSON.stringify(data))
                const s=globalThis.session={seat,send,poses:0,hits:[],status:null,stress,count,impacts:[],dropped:0,received:0,
                    type:stress?['coupe','muscle','rally'][seat]:'coupe',close:()=>socket.close()}
                socket.onmessage=({data})=>{
                    const msg=JSON.parse(data)
                    if(stress&&msg.type==='pose'&&++s.received%10===0){s.dropped++;return}
                    if(stress)setTimeout(()=>receive(msg),60)
                    else receive(msg)
                }
                function receive(msg){
                    if(msg.type==='impact')s.impacts.push(msg)
                    if(msg.type==='error')s.error=JSON.stringify(msg)
                    if(msg.type==='welcome'||msg.type==='state')s.code=msg.code
                    if(msg.type==='room'||msg.type==='state')s.status=msg
                    if(msg.type==='go')s.go=performance.now()+msg.delay
                    if(msg.type==='pose'){s.poses++;s.peer=msg}
                    if(msg.type==='hit')s.hits.push(msg)
                }
                socket.onopen=()=>send({type:seat?'join':'create',name:'Kern'+seat,code,track:'alpine',laps:1,car:{type:s.type}})
                socket.onclose=e=>s.error='socket closed '+e.code+' '+e.reason
                s.wait=async(test,label,ms=12000)=>{
                    const deadline=performance.now()+ms
                    while(!test()){
                        if(s.error||performance.now()>deadline)throw Error(label+' '+(s.error||JSON.stringify(s.status)))
                        await new Promise(r=>setTimeout(r,10))
                    }
                }
                await s.wait(()=>s.code&&s.status,'join')
                if(racing){
                    s.road=await import('/route.js')
                    s.driving=await import('/driving.js')
                    s.driving.loadCourse(s.road.courses.find(c=>c.id==='alpine'))
                }else{
                    s.game=await import('/gameplay.js')
                    if(stress)s.trial=(await import('/arena39.js')).trial(seat)
                    s.worker=new Worker('/__kern32/duel-worker.js',{type:'module'})
                    s.predictions=[]
                    s.worker.onmessage=({data})=>{if(data.ready)s.ready=true;else s.predictions.push(data)}
                    s.worker.onerror=e=>{s.error=e.message||'duel worker failed'}
                    s.worker.postMessage({weapons:[1,0].flatMap(index=>{
                        const w=s.game.catalog[index]
                        return [w.max,w.draw,w.reload,w.interval,w.body,w.head,w.falloffStart,w.falloffEnd,w.minFactor]
                    })})
                    await s.wait(()=>s.ready,'duel worker')
                }
            },{seat,port,code,racing,stress,count})
        }
        const both=fn=>Promise.all(pages.map(page=>page.evaluate(fn)))
        await both(async()=>session.wait(()=>session.status.players.length===session.count,'second seat'))
        if(racing){
            await pages[0].evaluate(()=>session.send({type:'setup',track:'alpine',laps:1,collisions:session.stress}))
            await both(async()=>{
                await session.wait(()=>session.status.collisions===session.stress,'setup')
                session.send({type:'lobbyReady',race:session.status.race,ready:true})
                await session.wait(()=>session.status.players.every(p=>p.lobbyReady),'ready')
            })
        }else{
            await pages[0].evaluate(()=>session.send({type:'plan',goal:2}))
            await both(async()=>{
                await session.wait(()=>session.status.goal===2,'plan')
                session.send({type:'ready',ready:true})
                await session.wait(()=>session.status.players.every(p=>p.ready),'ready')
            })
        }
        await pages[0].evaluate(()=>session.send({type:'start'}))
        console.log(game,'joined')
        if(process.argv.includes('--cut')){
            await both(async()=>{
                if(session.type&&session.status.track){
                    await session.wait(()=>session.status.phase==='loading','loading')
                    session.send({type:'ready',race:session.status.race})
                    await session.wait(()=>performance.now()>=session.go,'green')
                }else await session.wait(()=>session.status.phase==='live','live')
            })
            await pages.at(-1).close()
            const phase=await pages[0].evaluate(async()=>{
                await session.wait(()=>session.status.players.length===session.count-1,'disconnect')
                if(session.error)throw Error(session.error)
                return session.status.phase
            })
            if(!racing)assert.equal(phase,'lobby')
            console.log(game,'live disconnect',phase)
            return
        }
        const results=await both(racing?runRace:runDuel)
        console.log(game,JSON.stringify(results))
        if(stress){
            assert.ok(results.every(r=>r.dropped>0))
            if(racing)assert.ok(results.filter(r=>r.contacts>0).length>=2)
            await pages.at(-1).evaluate(()=>session.close())
            await pages[0].evaluate(()=>session.wait(()=>session.status.players.length<session.count,'departed'))
            console.log(game,'departure confirmed')
        }
        for(const result of results){
            assert.ok(result.poses>0)
            if(racing)assert.ok(result.finish && result.ticks>1000 && result.max<.001)
            else assert.ok(result.finish && result.hits>=6 && result.error===0 &&
                (!stress||result.rays===result.hits&&result.max<.001&&result.ticks===result.hits*60))
        }
        console.log('verified',JSON.stringify({game,stress,results}))
    }finally{
        try{await browser?.close()}finally{
            if(backend.exitCode===null){const exited=once(backend,'exit');backend.kill();await exited}
            await server?.close()
        }
    }
}

async function runRace(){
    const {wait,send,road,driving,seat}=session
    await wait(()=>session.status.phase==='loading','loading')
    const race=session.status.race
    send({type:'ready',race})
    await wait(()=>performance.now()>=session.go,'green')
    const car=driving.newDriver(session.type,!session.stress)
    let ticks=0
    const start=performance.now()
    while(car.distance<road.length){
        if(ticks>30000||session.error)throw Error(session.error||'race timeout')
        for(let i=0;i<6&&car.distance<road.length;i++){
            const impacts=session.impacts.splice(0)
            for(const event of impacts){
                event.boost=+car.boost
                driving.partyImpact(car,event)
            }
            const {distance:d,x,v,lateral}=car
            const target=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
            const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-target)*2.7+lateral*.35
            const keys=new Set(v>driving.brakeSpeed(d+9,x)?'s':'w')
            if(Math.abs(error)>1)keys.add(error>0?'a':'d')
            if(ticks>=200 && ticks<280 && !seat)keys.add('shift')
            const sample=kernProbe.before(car,keys,1/120,road.course.id,road.roadPoint)
            for(const e of impacts)kernProbe.impact(e,e.boost)
            kernProbe.traffic(sample,[])
            driving.driveCar(car,keys,1/120)
            kernProbe.after(sample,car,road.roadPoint)
            ticks++
        }
        const at=Math.round(ticks*1000/120)
        await new Promise(r=>setTimeout(r,Math.max(1,start+at-performance.now())))
        send({type:'state',race,at,pose:[car.distance,car.x,car.v,car.yaw,car.lift,car.tilt,car.steer,car.bodyRoll,car.airRoll,+car.boost]})
    }
    await wait(()=>session.status.players.every(p=>p.place),'finish',30000)
    await wait(()=>!kernProbe.report().pending,'drain')
    const report=kernProbe.report()
    return {type:session.type,dropped:session.dropped,contacts:report.contacts||0,poses:session.poses,finish:session.status.phase==='lobby'&&report.ticks===ticks,ticks,max:report.maxDeltaM,workerMs:report.workerMs,legacyMs:report.legacyMs,overheadMs:report.overheadMs}
}

async function runDuel(){
    const {seat,send,wait,game,worker,predictions}=session
    const inventory=game.createLoadout(), scores=[]
    for(let round=1;round<=3;round++){
        await wait(()=>session.status.phase==='live'&&session.status.round===round,'live')
        const active=(round-1)%2
        inventory.restart()
        if(!session.trial){
            send({type:'pose',round,index:1,x:0,y:0,z:(round+seat)%2?17:-17,yaw:0,pitch:0})
            await wait(()=>session.poses>=round,'peer pose')
        }
        for(let shot=0;shot<6;shot++){
            const n=session.hits.length
            if(shot===1)inventory.switchTo(1)
            for(let t=0;t<60;t++){
                inventory.update(1/120)
                if(session.trial){
                    const pos=session.trial.move()
                    if(t%6===5){
                        send({type:'pose',round,index:inventory.index,...pos,yaw:0,pitch:0})
                        await new Promise(r=>setTimeout(r,50))
                    }
                }
            }
            if(session.trial)await wait(()=>session.peer?.round===round,'live peer')
            const aim=session.trial?.trace(session.peer,active)??{distance:34,head:true}
            worker.postMessage({seat:active,shot,...aim},aim.ray?[aim.ray.buffer,aim.faces.buffer]:[])
            if(seat===active){
                await new Promise(r=>setTimeout(r,500))
                if(!inventory.shoot())throw Error('loadout')
                send({type:'hit',round,index:inventory.index,head:aim.head,sequence:shot+1})
            }
            await wait(()=>session.hits.length>n,'hit')
            const hit=session.hits[n]
            if(hit.killed)break
        }
        await wait(()=>['finished','break'].includes(session.status.phase),'round end')
        scores[session.hits.length-1]=session.status.players.map(p=>p.score)
    }
    await wait(()=>predictions.length===session.hits.length,'predictions')
    let error=0
    for(const [i,hit] of session.hits.entries()){
        const predicted=predictions[i]
        for(const field of ['hp','shield','damage'])error=Math.max(error,Math.abs(predicted[field]-hit[field]))
        if(scores[i])for(const seat of [0,1])error=Math.max(error,Math.abs(predicted.scores[seat]-scores[i][seat]))
    }
    await wait(()=>!kernProbe.report().pending,'movement')
    const report=kernProbe.report()
    return {ticks:report.ticks,max:report.maxDeltaM,rays:predictions.filter(p=>p.tag===2).length,
        dropped:session.dropped,finish:session.status.phase==='finished',poses:session.poses,hits:session.hits.length,error,simulationMs:predictions.at(-1).elapsed}
}
for(const game of ['racing','shooter'])if(!process.argv[2]||process.argv[2]==='--stress'||process.argv[2]===game)await party(game)
