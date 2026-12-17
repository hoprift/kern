import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {WebSocket} from 'ws'
import {runtime} from './start45.mjs'

const closed=randomBytes(20).toString('hex')
const s=await runtime.listen({closed})
const {origin}=s
const get=(path,headers={})=>fetch(origin+path,{headers})
const post=(path,headers)=>fetch(origin+path,{method:'POST',headers:{origin,...headers}})
const login=secret=>post('/test-login',{Authorization:'Bearer '+secret})
const clients=[]
try{
    for(const path of ['/healthz','/__kern32/sdk/index.js','/test46.html'])
        assert.equal((await get(path)).status,401)
    assert.equal((await post('/party-ticket',{'x-kern':'45'})).status,401)
    assert.equal((await login('bad')).status,401)
    assert.equal((await post('/test-login',{origin:'http://invalid.example',Authorization:'Bearer '+closed})).status,403)
    const result=await login(closed)
    assert.equal(result.status,204)
    const cookie=result.headers.get('set-cookie')
    assert.match(cookie,/HttpOnly; SameSite=Strict/)
    const headers={cookie:cookie.split(';')[0],'X-Kern':'45'}
    assert.equal((await get('/healthz',headers)).status,200)
    assert.equal((await get('/__kern32/sdk/index.js',headers)).status,200)
    async function open(){
        const ticket=await post('/party-ticket',headers)
        assert.equal(ticket.status,200)
        const ws=new WebSocket(origin.replace('http:','ws:')+'/party-ws',await ticket.text(),{origin,headers})
        clients.push(ws)
        await once(ws,'open')
        return ws
    }
    async function send(ws,data){
        const next=once(ws,'message',{signal:AbortSignal.timeout(3000)})
        ws.send(JSON.stringify(data))
        return JSON.parse((await next)[0])
    }
    const a=await open(),b=await open()
    const {invite,code}=await send(a,{type:'create',name:'A',track:'alpine',laps:1})
    assert.match(invite,/^[a-f0-9]{48}$/)
    const join={type:'join',name:'B',code}
    assert.equal((await send(b,join)).type,'error')
    assert.equal((await send(b,{...join,invite:'wrong'})).type,'error')
    assert.equal((await send(b,{...join,invite})).type,'welcome')
    const health=await (await get('/healthz',headers)).json()
    assert.equal(health.clients,2)
    assert.ok(!JSON.stringify(health).includes(invite))
    console.log('Closed access, session, invitation and telemetry OK')
}finally{
    clients.forEach(c=>c.terminate())
    await s.close()
}
