import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {serve} from './server.mjs'

const online=process.argv.includes('--online')||process.argv.includes('--closed')
const server=online?await (await import('./probe45.mjs')).start():await serve('racing',0,true)
const url=new URL('/party-ws',server.resolvedUrls.local[0].replace('http:','ws:'))
const clients=[],invites=new Map()
async function until(test){
    const limit=Date.now()+25000
    while(!test()){
        if(Date.now()>limit)throw Error('Timeout '+test)
        await new Promise(resolve=>setTimeout(resolve,20))
    }
}
async function enter(track,code){
    const ws=online?await server.connect():new WebSocket(url)
    const p={ws,send:data=>ws.send(JSON.stringify(data))}
    clients.push(p)
    ws.on('message',raw=>{
        const m=JSON.parse(raw)
        if(m.type==='welcome'){p.id=m.id;p.code=m.code;invites.set(m.code,m.invite)}
        if(m.type==='room'){assert.ok(!m.players.some(p=>p.token||p.lastFrame||p.invite));p.room=m}
        if(m.type==='frame')p.frame=m
        if(m.type==='error')p.error=m.message
    })
    await once(ws,'open')
    p.send({type:code?'join':'create',track,laps:1,name:'P'+clients.length,code,invite:invites.get(code),car:{type:'coupe'}})
    await until(()=>p.room||p.error)
    return p
}
async function load(group){
    const [host]=group
    const race=host.room.race
    for(const c of group)c.send({type:'lobbyReady',race,ready:true})
    await until(()=>host.room.players.every(p=>p.lobbyReady))
    host.send({type:'start'})
    await until(()=>group.every(c=>c.room.phase==='loading'))
}
try{
    const first=await enter('alpine'),second=await enter('mesa')
    const a=[first],b=[second,await enter(null,second.code)]
    for(let i=1;i<6;i++)a.push(await enter(null,first.code))
    assert.ok((await enter(null,first.code)).error)
    await load(a)
    first.send({type:'cancel',race:first.room.race})
    await until(()=>a.every(c=>c.room.phase==='lobby'))
    assert.ok(first.room.players.every(p=>!p.lobbyReady))
    await Promise.all([load(a),load(b)])
    for(const c of [...a,...b])c.send({type:'ready',race:c.room.race})
    await until(()=>[...a,...b].every(c=>c.room.phase==='racing'))
    assert.ok((await enter(null,second.code)).error)
    await until(()=>first.frame&&second.frame)
    assert.equal(first.frame.field.length,6)
    assert.equal(second.frame.field.length,2)
    assert.equal(first.frame.race,2)
    assert.equal(second.frame.race,1)
    first.send({type:'input',race:1,seq:1,axis:1,gas:1,brake:0,hand:false,nitro:false,fire:0})
    await until(()=>first.frame.tick>30)
    assert.equal(first.frame.seq,0)
    second.ws.terminate()
    await until(()=>b[1].room.players.length===1)
    assert.equal(b[1].room.players[0].id,b[1].id)
    assert.equal(first.room.players.length,6)
    console.log('Concurrent rooms, capacity, loading cancellation, stale input and host disconnect OK')
}finally{
    clients.forEach(c=>c.ws.terminate())
    await server.close()
}
