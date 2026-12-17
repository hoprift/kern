import assert from 'node:assert/strict'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs'
import {request} from 'node:https'
import {DatabaseSync} from 'node:sqlite'
import {WebSocket} from 'ws'
import {runtime} from './start45.mjs'
import {start} from './probe45.mjs'

const tmp=mkdtempSync(join(tmpdir(),'kern45-'))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const msg=async ws=>JSON.parse((await once(ws,'message',{signal:AbortSignal.timeout(5000)}))[0])
async function tlsTest(){
    const key=join(tmp,'key.pem'),cert=join(tmp,'cert.pem')
    const git='C:/Program Files/Git/usr/bin/openssl.exe'
    execFileSync(existsSync(git)?git:'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
        '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'pipe'})
    const ca=readFileSync(cert)
    const config=runtime.config({KERN_KEY:key,KERN_CERT:cert,KERN_ORIGIN:'https://127.0.0.1:5345'})
    const s=await runtime.listen({...config,port:0,origin:null,file:':memory:',password:'test'})
    try{
        const origin=s.origin
        const ticket=(auth,source=origin)=>new Promise((resolve,reject)=>{
            request(origin+'/party-ticket',{ca,method:'POST',headers:{Origin:source,'X-Kern':'45',Authorization:'Bearer '+auth}},res=>{
                let body=''
                res.on('data',c=>body+=c)
                res.on('end',()=>resolve({status:res.statusCode,body}))
            }).on('error',reject).end()
        })
        assert.equal((await ticket('bad')).status,401)
        assert.equal((await ticket('test','https://invalid.example')).status,403)
        const {body,status}=await ticket('test')
        assert.equal(status,200)
        const open=()=>new WebSocket(origin.replace('https:','wss:')+'/party-ws',body,{ca,origin})
        const ws=open()
        await once(ws,'open')
        await assert.rejects(once(open(),'open'))
        ws.send(JSON.stringify({type:'ping',at:10}))
        assert.equal((await msg(ws)).at,10)
        ws.close()
    }finally{await s.close()}
}
async function recovery(){
    const s=await start({grace:450})
    const clients=[]
    async function enter(data){
        const ws=await s.connect()
        clients.push(ws)
        await once(ws,'open')
        ws.send(JSON.stringify(data))
        return ws
    }
    try{
        for(const path of ['/online45.mjs','/racing.sqlite','/assets/../package.json'])
            assert.equal((await fetch(s.origin+path)).status,404)
        const a=await enter({type:'create',name:'A',track:'alpine',laps:1})
        const {token,code,id}=await msg(a)
        assert.ok(token)
        a.terminate()
        const b=await enter({type:'resume',code,token})
        const welcome=await msg(b)
        assert.equal(welcome.id,id)
        assert.notEqual(welcome.token,token)
        const stale=await enter({type:'resume',code,token})
        assert.equal((await once(stale,'close'))[0],1008)
        b.terminate()
        await sleep(600)
        assert.equal((await s.health()).rooms,0)
        const flood=await enter({type:'ping',at:0})
        for(let i=0;i<200;i++)flood.send('{"type":"ping","at":1}')
        assert.equal((await once(flood,'close'))[0],1008)
        let status
        for(let i=0;i<40&&status!==429;i++){
            const res=await fetch(s.origin+'/party-ticket',{method:'POST',headers:{origin:s.origin,'X-Kern':'45'}})
            status=res.status
            await res.text()
        }
        assert.equal(status,429)
    }finally{clients.forEach(c=>c.terminate());await s.close()}
}
try{
    assert.throws(()=>runtime.config({KERN_HOST:'0.0.0.0'}))
    const path=join(tmp,'results.sqlite')
    const r={run:'a',track:'alpine',laps:1,action:false,players:[{id:1,place:1,time:60,earned:10,points:8,name:'Test'}]}
    const db=runtime.results(path)
    assert.equal(db.save(r),1)
    db.close()
    const again=runtime.results(path)
    assert.equal(again.save(r),0)
    again.close()
    const read=new DatabaseSync(path,{readOnly:true})
    assert.deepEqual(JSON.parse(read.prepare('SELECT results FROM races').get().results),[{id:1,place:1,time:60,earned:10,points:18}])
    read.close()
    await tlsTest()
    await recovery()
    console.log('TLS, tickets, limits, resume and durable results OK')
}finally{rmSync(tmp,{recursive:true,force:true})}
