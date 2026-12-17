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
export function installParty(http){
    const sockets=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:4096})
    const rooms=new Map()
    let lastId=0
    function broadcast(r,m){for(const p of r.players)send(p.ws,m)}
    function sync(r){
        const players=r.players.map(({ws,seq,...data})=>data)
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
        r.start=now()+3000
        r.worker.postMessage({type:'go',at:r.start})
        sync(r)
        broadcast(r,{type:'go',race:r.race,delay:Math.max(0,r.start-now())})
        r.timeout=setTimeout(()=>cancel(r,'Zeitlimit erreicht.'),15*60*1000)
    }
    function start(r){
        if(r.players.length<2||!r.players.every(p=>p.lobbyReady))return
        if(r.completed===r.series.length){
            r.completed=0;r.standings=[]
            if(r.series.length)Object.assign(r,r.series[0])
            for(const p of r.players)p.points=0
        }
        r.race++;r.phase='loading';r.loaded=false
        for(const p of r.players)Object.assign(p,{ready:false,lobbyReady:false,place:null,time:null,earned:0,seq:0})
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
            let changed=false
            const others=frame.drivers.map(({id,pose,kind,state})=>({id,pose,kind,power:state.power,finish:state.finish}))
            for(const p of r.players){
                const own=frame.drivers.find(c=>c.id===p.id)
                if(own.state.finish&&!p.place){
                    p.place=own.state.rank;p.time=own.state.finish;p.earned=own.state.earned;changed=true
                }
                send(p.ws,{type:'frame',race,tick:frame.tick,seq:own.seq,self:own.state,field:others,items:frame.items})
            }
            if(r.players.every(p=>p.place))complete(r)
            else if(changed)sync(r)
        })
        r.timeout=setTimeout(()=>cancel(r,'Laden dauerte zu lange.'),90000)
        sync(r)
    }
    function update(r,p,m){
        if(m.type==='input'){
            if(r.phase!=='racing'||p.place||m.race!==r.race||!validInput(m,p.seq))return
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
    sockets.on('connection',ws=>{
        let r,p,budget=120,stamp=now()
        const error=message=>send(ws,{type:'error',message})
        ws.alive=true
        ws.on('pong',()=>ws.alive=true)
        ws.on('error',()=>ws.terminate())
        ws.on('message',(bytes,binary)=>{
            const t=now()
            budget=Math.min(120,budget+(t-stamp)*.09)-1;stamp=t
            if(binary||budget<0){ws.close(1008);return}
            let m
            try{m=JSON.parse(bytes.toString())}catch{return}
            if(!m||typeof m.type!=='string')return
            if(m.type==='ping'&&Number.isSafeInteger(m.at)){send(ws,{type:'pong',at:m.at});return}
            if(p){update(r,p,m);return}
            if(!['create','join'].includes(m.type))return
            const name=typeof m.name==='string'?m.name.trim():''
            if(!name||name.length>16||/[\x00-\x1f]/.test(name))return error('Fahrername ungültig.')
            if(m.type==='create'){
                if(rooms.size>=16||!course(m))return error('Raum nicht verfügbar.')
                let code
                do{code=randomBytes(3).toString('hex').toUpperCase()}while(rooms.has(code))
                r={...course(m),code,action:m.action===true,collisions:true,series:[],standings:[],completed:0,race:0,phase:'lobby',players:[]}
                rooms.set(code,r)
            }else{
                const target=rooms.get(m.code)
                if(!target||target.phase!=='lobby'||target.players.length>=6||
                    target.completed&&target.completed<target.series.length)return error('Raum nicht verfügbar.')
                r=target
            }
            p={ws,id:++lastId,name,car:car(m.car),points:0,seq:0,lobbyReady:false,ready:false,place:null}
            r.players.push(p)
            send(ws,{type:'welcome',code:r.code,id:p.id})
            sync(r)
        })
        ws.on('close',()=>{
            if(!p)return
            r.players=r.players.filter(q=>q!==p)
            if(!r.players.length){stop(r);rooms.delete(r.code);return}
            if(r.phase==='loading'||r.phase==='racing'&&now()<r.start){cancel(r);return}
            if(r.phase==='racing'){
                r.worker.postMessage({type:'leave',id:p.id})
                if(r.players.every(q=>q.place)){complete(r);return}
            }
            sync(r)
        })
    })
    function upgrade(req,socket,head){
        if(req.url!=='/party-ws')return
        if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host){socket.destroy();return}
        sockets.handleUpgrade(req,socket,head,ws=>sockets.emit('connection',ws))
    }
    http.on('upgrade',upgrade)
    const heartbeat=setInterval(()=>{
        for(const ws of sockets.clients){
            if(!ws.alive){ws.terminate();continue}
            ws.alive=false;ws.ping()
        }
    },12000)
    heartbeat.unref()
    return ()=>{
        clearInterval(heartbeat);http.off('upgrade',upgrade)
        for(const room of rooms.values())stop(room)
        for(const ws of sockets.clients)ws.terminate()
        sockets.close()
    }
}
