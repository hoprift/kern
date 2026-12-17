import {Worker} from 'node:worker_threads'
import {randomBytes,randomInt} from 'node:crypto'
import {WebSocketServer,WebSocket} from 'ws'
import {courses} from '../../../../racing/route.js'
import {models} from '../../../../racing/fleet.js'

const tracks=new Set(courses.map(c=>c.id))
const parts=new Set('type paint stripe rim tint finish wheel wing neon kit detail lamps brake pattern rimSize ride camber wingHeight frontKit rearKit hood intake seat steering steeringSize cage'.split(' '))
function car(data){
    const value=Object.fromEntries(Object.entries(data??{}).filter(([k,v])=>parts.has(k)&&typeof v==='string'&&/^[a-zA-Z0-9#]{1,16}$/.test(v)))
    if(!Object.hasOwn(models,value.type))value.type='coupe'
    return value
}
function course(m){
    if(tracks.has(m?.track)&&[1,2,3].includes(m.laps))return {track:m.track,laps:m.laps}
}
const keys=new Set(['type','race','seq','axis','gas','brake','hand','nitro','fire'])
export function validInput(m,seq){
    return m.type==='input'&&Object.keys(m).every(k=>keys.has(k))&&Number.isSafeInteger(m.seq)&&m.seq>seq&&m.seq<=seq+256&&
        Number.isFinite(m.axis)&&Math.abs(m.axis)<=1&&[m.brake,m.gas].every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&
        typeof m.hand==='boolean'&&typeof m.nitro==='boolean'&&[-1,0,1].includes(m.fire)
}
function send(ws,data){
    if(ws.readyState!==WebSocket.OPEN)return
    if(ws.bufferedAmount>1048576){ws.terminate();return}
    ws.send(JSON.stringify(data))
}
const points=[10,8,6,4,2,1]
const now=()=>performance.timeOrigin+performance.now()
export function installParty(http,options={}){
    const sockets=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:4096})
    const rooms=new Map()
    let lastId=0,disconnects=0
    function broadcast(r,m){for(const p of r.players)send(p.ws,m)}
    function sync(r){
        const players=r.players.map(({ws,seq,token,expiry,lastFrame,...data})=>data)
        const {track,laps,action,collisions,phase,race,completed,series,standings}=r
        broadcast(r,{type:'room',players,track,laps,action,collisions,phase,race,completed,series,standings,points})
    }
    function stop(r){
        clearTimeout(r.timeout)
        const worker=r.worker
        r.worker=null
        worker?.terminate()
        r.phase='lobby'
        for(const p of r.players){p.ready=false;p.lobbyReady=false}
    }
    function cancel(r,reason){
        stop(r)
        for(const p of r.players){p.place=null;p.time=null}
        sync(r)
        if(reason)broadcast(r,{type:'error',message:reason})
    }
    function complete(r){
        try{options.save?.(r)}
        catch{broadcast(r,{type:'error',message:'Ergebnis konnte nicht gespeichert werden.'})}
        stop(r)
        for(const p of r.players)p.points+=p.earned
        if(r.series.length){
            r.completed++
            r.standings=r.players.map(({id,name,points,earned,place,time})=>({id,name,points,earned,place,time}))
                .sort((a,b)=>b.points-a.points||a.place-b.place)
            if(r.series[r.completed])Object.assign(r,r.series[r.completed])
        }
        sync(r)
    }
    function ready(r){
        if(!r.loaded||r.phase!=='loading'||!r.players.every(p=>p.ready))return
        clearTimeout(r.timeout)
        r.phase='racing'
        r.rate=null;r.rateTick=0
        r.start=now()+3000;r.sampleAt=r.start
        r.worker.postMessage({type:'go',at:r.start})
        sync(r)
        broadcast(r,{type:'go',race:r.race,delay:Math.max(0,r.start-now())})
        r.timeout=setTimeout(()=>cancel(r,'Zeitlimit erreicht.'),15*60*1000)
    }
    function start(r){
        if(options.draining?.()||r.players.some(p=>p.expiry)||r.players.length<2||!r.players.every(p=>p.lobbyReady))return
        if(r.completed===r.series.length){
            r.completed=0;r.standings=[]
            if(r.series.length)Object.assign(r,r.series[0])
            for(const p of r.players)p.points=0
        }
        r.run=randomBytes(16).toString('hex');r.rate=null;r.race++;r.phase='loading';r.loaded=false
        for(const p of r.players)Object.assign(p,{ready:false,lobbyReady:false,place:null,time:null,earned:0,seq:0,lastFrame:null})
        const {track,laps,action,collisions,race}=r
        const players=r.players.map(({id,car})=>({id,car}))
        const worker=r.worker=new Worker(new URL('./worker44.mjs',import.meta.url),{
            execArgv:[],workerData:{players,track,laps,action,collisions,race,seed:randomInt(4294967296)}
        })
        worker.on('error',e=>{console.error(e);if(r.worker===worker)cancel(r,'Kern konnte das Rennen nicht ausführen.')})
        worker.on('exit',()=>{if(r.worker===worker)cancel(r,'Simulation beendet.')})
        worker.on('message',frame=>{
            if(r.worker!==worker)return
            if(frame.type==='loaded'){r.loaded=true;ready(r);return}
            if(r.phase!=='racing'||frame.race!==r.race)return
            const stamp=now()
            if(stamp-r.sampleAt>=1000){
                r.rate=(frame.tick-r.rateTick)*1000/(stamp-r.sampleAt)
                r.sampleAt=stamp;r.rateTick=frame.tick
            }
            let changed=false
            const others=frame.drivers.map(({id,pose,kind,state})=>({id,pose,kind,power:state.power,finish:state.finish}))
            for(const p of r.players){
                const own=frame.drivers.find(c=>c.id===p.id)
                if(own.state.finish&&!p.place){
                    p.place=own.state.rank;p.time=own.state.finish;p.earned=own.state.earned;changed=true
                }
                send(p.ws,p.lastFrame={type:'frame',race,tick:frame.tick,seq:own.seq,self:own.state,field:others,items:frame.items})
            }
            if(r.players.every(p=>p.place))complete(r)
            else if(changed)sync(r)
        })
        r.timeout=setTimeout(()=>cancel(r,'Laden dauerte zu lange.'),90000)
        sync(r)
    }
    function update(r,p,m){
        if(m.type==='input'){
            if(r.phase!=='racing'||p.place||m.race!==r.race||!validInput(m,p.seq)){options.invalid?.();return}
            p.seq=m.seq;r.worker.postMessage({...m,id:p.id});return
        }
        const host=r.players[0]===p
        if(r.phase==='loading'&&m.race===r.race){
            if(m.type==='cancel'&&host)cancel(r)
            if(m.type==='ready'&&!p.ready){p.ready=true;sync(r);ready(r)}
            return
        }
        if(r.phase!=='lobby')return
        if(m.type==='start'&&host){start(r);return}
        if(m.type==='emote'&&typeof m.move==='string'&&/^[a-zA-Z0-9_-]{1,24}$/.test(m.move)){
            for(const q of r.players)if(q!==p)send(q.ws,{type:'emote',move:m.move,id:p.id})
            return
        }
        if(m.type==='lobbyReady'&&m.race===r.race&&typeof m.ready==='boolean')p.lobbyReady=m.ready
        else if(m.type==='car'){p.car=car(m.car);p.lobbyReady=false}
        else if(m.type==='setup'&&host&&course(m)&&!(r.completed&&r.completed<r.series.length)){
            if(m.series!==undefined&&(!Array.isArray(m.series)||m.series.length<2||m.series.length>10||!m.series.every(course)))return
            r.series=(m.series??[]).map(course)
            Object.assign(r,r.series[0]??course(m),{completed:0,standings:[],action:m.action===true,collisions:m.collisions===true})
            for(const q of r.players){q.lobbyReady=false;q.points=0}
        }else return
        sync(r)
    }
    sockets.on('connection',(ws,ip)=>{
        let r,p,budget=120,lobbyBudget=20,stamp=now(),activity=stamp
        const deadline=options.admit?setTimeout(()=>ws.close(1008),10000):null
        function welcome(){
            clearTimeout(deadline)
            p.token=options.grace?randomBytes(32).toString('hex'):undefined
            send(ws,{type:'welcome',code:r.code,invite:r.invite,id:p.id,token:p.token,seq:p.seq})
            sync(r)
        }
        const error=message=>send(ws,{type:'error',message})
        ws.idle=()=>options.admit&&r?.phase==='lobby'&&now()-activity>20*60000
        ws.alive=true
        ws.on('pong',data=>{
            ws.alive=true
            if(ws.probe&&data.toString()===ws.probe){
                ws.rtt=performance.now()-ws.sentAt
                ws.probe=null
            }
        })
        if(options.privateRooms)probe(ws)
        ws.on('error',()=>ws.terminate())
        ws.on('message',(bytes,binary)=>{
            const t=now()
            lobbyBudget=Math.min(20,lobbyBudget+(t-stamp)*.005)
            budget=Math.min(120,budget+(t-stamp)*.09)-1;stamp=t
            if(ws.readyState!==WebSocket.OPEN)return
            if(binary||budget<0){ws.close(1008);return}
            let m
            try{m=JSON.parse(bytes.toString())}catch{return}
            if(!m||typeof m.type!=='string')return
            if(m.type==='ping'&&Number.isSafeInteger(m.at)){send(ws,{type:'pong',at:m.at});return}
            if(p){
                if(p.ws!==ws)return
                if(m.type==='leave'){p.token=null;ws.close(1000);return}
                if(options.admit&&m.type!=='input'&&--lobbyBudget<0)return ws.close(1008)
                activity=t
                update(r,p,m);return
            }
            if(options.permit&&!options.permit(ip,2))return ws.close(1008)
            if(m.type==='resume'&&options.grace){
                const room=rooms.get(m.code)
                const driver=room?.players.find(q=>q.token&&q.token===m.token)
                if(!driver)return ws.close(1008)
                r=room;p=driver
                clearTimeout(p.expiry);p.expiry=null
                const old=p.ws
                p.ws=ws;old.terminate()
                welcome()
                if(p.lastFrame)send(ws,p.lastFrame)
                if(r.phase==='racing')send(ws,{type:'clock',race:r.race,delay:r.start-now()})
                options.event?.('resume')
                return
            }
            if(options.draining?.())return error('Server wird neu gestartet.')
            if(!['create','join'].includes(m.type))return
            const name=typeof m.name==='string'?m.name.trim():''
            if(!name||name.length>16||/[\x00-\x1f]/.test(name))return error('Fahrername ungültig.')
            if(m.type==='create'){
                if(rooms.size>=16||!course(m))return error('Raum nicht verfügbar.')
                let code
                do{code=randomBytes(3).toString('hex').toUpperCase()}while(rooms.has(code))
                r={...course(m),code,invite:options.privateRooms?randomBytes(24).toString('hex'):undefined,action:m.action===true,collisions:true,series:[],standings:[],completed:0,race:0,phase:'lobby',players:[]}
                rooms.set(code,r)
            }else{
                const target=rooms.get(m.code)
                if(!target||options.privateRooms&&m.invite!==target.invite||target.phase!=='lobby'||target.players.length>=6||
                    target.completed&&target.completed<target.series.length)return error('Raum nicht verfügbar.')
                r=target
            }
            p={ws,id:++lastId,name,car:car(m.car),points:0,seq:0,lobbyReady:false,ready:false,place:null}
            r.players.push(p)
            welcome()
        })
        ws.on('close',code=>{
            clearTimeout(deadline)
            if(!p||p.ws!==ws||!rooms.has(r.code))return
            if(options.grace&&p.token&&code!==1008&&code!==1000){
                disconnects++
                p.expiry=setTimeout(remove,options.grace)
                return
            }
            remove()
        })
        function remove(){
            if(p.ws!==ws||rooms.get(r.code)!==r)return
            r.players=r.players.filter(q=>q!==p)
            if(!r.players.length){stop(r);rooms.delete(r.code);return}
            if(r.phase==='loading'||r.phase==='racing'&&now()<r.start){cancel(r);return}
            if(r.phase==='racing'){
                r.worker.postMessage({type:'leave',id:p.id})
                if(r.players.every(q=>q.place)){complete(r);return}
            }
            sync(r)
        }
    })
    function upgrade(req,socket,head){
        if(options.admit){
            if(req.url!=='/party-ws'||sockets.clients.size>=128||!options.admit(req))return socket.destroy()
        }else if(req.url!=='/party-ws')return
        if(!options.admit&&req.headers.origin&&req.headers.origin!=='http://'+req.headers.host){socket.destroy();return}
        sockets.handleUpgrade(req,socket,head,ws=>sockets.emit('connection',ws,req.socket.remoteAddress))
    }
    http.on('upgrade',upgrade)
    function probe(ws){
        ws.probe=randomBytes(6).toString('hex')
        ws.sentAt=performance.now()
        ws.ping(ws.probe)
    }
    const heartbeat=setInterval(()=>{
        for(const ws of sockets.clients){
            if(ws.idle()){ws.close(1008);continue}
            if(!ws.alive){ws.terminate();continue}
            ws.alive=false;probe(ws)
        }
    },12000)
    heartbeat.unref()
    function dispose(){
        clearInterval(heartbeat);http.off('upgrade',upgrade)
        for(const room of rooms.values()){
            for(const p of room.players)clearTimeout(p.expiry)
            stop(room)
        }
        rooms.clear()
        for(const ws of sockets.clients)ws.terminate()
        sockets.close()
    }
    function mean(values){
        const samples=values.filter(Number.isFinite)
        return samples.length?Math.round(samples.reduce((a,b)=>a+b)/samples.length):null
    }
    dispose.stats=()=>{
        const active=[...rooms.values()].filter(r=>r.phase!=='lobby')
        return {clients:sockets.clients.size,rooms:rooms.size,active:active.length,disconnects,
            ping:mean([...sockets.clients].map(ws=>ws.rtt)),hz:mean(active.map(r=>r.rate))}
    }
    return dispose
}
