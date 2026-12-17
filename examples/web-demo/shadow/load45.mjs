import {once} from 'node:events'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {start} from './probe45.mjs'

const s=await start()
const clients=[],invites=new Map()
async function until(test){
    const end=Date.now()+20000
    while(!test()){
        if(Date.now()>end)throw Error('Timeout '+test)
        await wait(20)
    }
}
async function enter(track,code){
    const ws=await s.connect()
    const c={ws,tick:0,seq:0,dropped:0,send:m=>{if(ws.readyState===1)ws.send(JSON.stringify(m))}}
    clients.push(c)
    ws.on('message',raw=>{
        const m=JSON.parse(raw)
        if(m.type==='welcome'){c.code=m.code;invites.set(m.code,m.invite)}
        if(m.type==='room'){
            c.room=m
            if(m.phase==='loading'&&!c.loaded){
                c.loaded=true
                c.send({type:'ready',race:m.race})
            }
        }
        if(m.type==='frame'){
            assert.ok(m.tick>c.tick&&m.field.length===3&&Number.isFinite(m.self.distance))
            c.tick=m.tick
            c.ack=m.seq
            if(++c.seq%7===0){c.dropped++;return}
            const input={type:'input',race:1,axis:0,gas:1,brake:0,hand:false,nitro:false,fire:0,seq:c.seq}
            setTimeout(()=>c.send(input),s.closed?230+c.seq%5*17:60+c.seq%5*7)
        }
    })
    await once(ws,'open')
    c.send({type:code?'join':'create',name:'P'+clients.length,code,invite:invites.get(code),track,laps:1,action:true})
    await until(()=>c.room)
    return c
}
try{
    const hosts=[]
    for(const track of ['alpine','mesa','coast2','alpine']){
        const h=await enter(track)
        hosts.push(h)
        await enter(track,h.code)
        await enter(track,h.code)
    }
    for(const c of clients)c.send({type:'lobbyReady',race:0,ready:true})
    await until(()=>hosts.every(h=>h.room.players.every(p=>p.lobbyReady)))
    for(const h of hosts)h.send({type:'start'})
    await until(()=>clients.every(c=>c.tick>=600))
    assert.ok(clients.every(c=>c.ack>80&&c.dropped>=14))
    const health=await s.health()
    assert.equal(health.active,4)
    if(s.closed)assert.ok(health.hz>0&&Number.isFinite(health.ping))
    console.log({...health,dropped:clients.reduce((n,c)=>n+c.dropped,0),minAck:Math.min(...clients.map(c=>c.ack))})
    const done=s.close(6000)
    assert.equal((await s.health()).ready,false)
    await assert.rejects(s.connect(),/503/)
    for(const c of clients)c.ws.close(1000)
    await done
    await assert.rejects(fetch(s.origin+'/healthz'))
}finally{
    clients.forEach(c=>c.ws.terminate())
    await s.close()
}
