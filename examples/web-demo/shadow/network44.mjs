import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {serve} from './server.mjs'
import * as road from '../../../../racing/route.js'
import {loadCourse,brakeSpeed} from '../../../../racing/driving.js'

loadCourse(road.courses.find(c=>c.id==='alpine'))
const online=process.argv.includes('--online')||process.argv.includes('--closed')
const server=online?await (await import('./probe45.mjs')).start():await serve('racing',0,true)
const url=new URL('/party-ws',server.resolvedUrls.local[0].replace('http:','ws:'))
const clients=[],invites=new Map()
const send=(c,m)=>{if(c.ws.readyState===1)c.ws.send(JSON.stringify(m))}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function wait(check,ms=12000){
    const until=Date.now()+ms
    while(!check()){
        if(Date.now()>until)throw Error('Timeout '+check+' '+clients.map(c=>[c.room?.phase,c.frame?.tick,c.frame?.self.distance,c.error]))
        await sleep(20)
    }
}
async function connect(name,code){
    const ws=online?await server.connect():new WebSocket(url)
    const c={ws,seq:0,frames:0,lost:0}
    clients.push(c)
    ws.on('message',bytes=>{
        const m=JSON.parse(bytes)
        if(m.type==='error')c.error=m.message
        if(m.type==='welcome')invites.set(m.code,m.invite)
        if(m.type==='welcome')Object.assign(c,{id:m.id,code:m.code})
        if(m.type==='room'){
            c.room=m
            if(m.phase==='loading'&&!c.loaded){c.loaded=true;send(c,{type:'ready',race:m.race})}
        }
        if(m.type==='go')c.go=m
        if(m.type!=='frame')return
        assert.ok(!c.frame||m.tick>c.frame.tick)
        c.frame=m;c.frames++
        const {distance:d,x,v,lateral,finish}=m.self
        if(finish||!c.auto)return
        const target=road.forked(d)?(x>0?4.75:-4.75):road.dirt(d)?(x< -1.6?-4.5:2.6):0
        const error=road.drivingTurn(d+v*.18,x)*v*v*.285+(x-target)*2.7+lateral*.35
        const brake=+(v>brakeSpeed(d+9,x))
        const msg={type:'input',race:m.race,seq:++c.seq,axis:Math.abs(error)>1?-Math.sign(error):0,
            gas:1-brake,brake,hand:false,nitro:m.tick>200&&m.tick<280,fire:m.field.find(f=>f.id===c.id).kind==null?0:1}
        if(c.lag&&c.seq%7===0){c.lost++;return}
        setTimeout(()=>send(c,msg),c.lag?65+(c.seq%4)*8:0)
    })
    await once(ws,'open')
    send(c,{type:code?'join':'create',track:'alpine',laps:1,action:true,car:{type:'coupe'},name,code,invite:invites.get(code)})
    await wait(()=>c.room||c.error)
    return c
}
try{
    const a=await connect('Ada'),b=await connect('Ben',a.code),c=await connect('Cam',a.code)
    assert.ok(a.code&&b.id&&c.id)
    send(b,{type:'setup',track:'mesa',laps:3})
    send(a,{type:'setup',track:'alpine',laps:1,collisions:true,action:true,series:[{track:'alpine',laps:1},{track:'mesa',laps:2}]})
    await wait(()=>clients.every(p=>p.room.series.length===2))
    for(const p of clients)send(p,{type:'lobbyReady',race:0,ready:true})
    await wait(()=>a.room.players.every(p=>p.lobbyReady))
    send(a,{type:'start'})
    await wait(()=>clients.every(p=>p.go),30000)
    assert.ok(clients.every(p=>p.go.race===1&&p.go.delay>2500))
    console.log('grid',a.room.players.length,a.room.track)
    const forged={type:'input',seq:1,race:1,axis:0,gas:1,brake:0,hand:false,nitro:false,fire:0}
    for(const m of [{...forged,race:0},{...forged,axis:4},{...forged,score:999},{...forged,seq:50000},
        {type:'state',pose:[999999]},{type:'finish',time:0},{type:'throw',kind:3},{type:'pickup',box:0}])send(a,m)
    await wait(()=>a.frame?.tick>=24)
    assert.equal(a.frame.seq,0);assert.equal(a.frame.self.distance,0)
    a.auto=b.auto=true;b.lag=true
    await wait(()=>a.frame.tick>140)
    c.ws.close(1000)
    await wait(()=>a.room.players.length===2)
    assert.equal(a.room.phase,'racing')
    await wait(()=>a.room.phase==='lobby'&&b.room.phase==='lobby',180000)
    assert.equal(a.room.completed,1);assert.equal(a.room.track,'mesa')
    assert.deepEqual(a.room.standings,b.room.standings)
    assert.deepEqual(a.room.standings.map(s=>s.points),[10,8])
    assert.ok(a.room.standings.every(s=>s.time>25&&s.time<180))
    assert.ok(b.lost>10)
    if(online){
        const health=await server.health()
        assert.equal(health.saved,1)
        assert.ok(health.invalidInputs>=4)
    }
    console.log(JSON.stringify({standings:a.room.standings,lost:b.lost,frames:a.frames}))
}finally{
    clients.forEach(c=>c.ws.terminate())
    await server.close()
}
