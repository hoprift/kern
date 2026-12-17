import {createServer as http} from 'node:http'
import {createServer as https} from 'node:https'
import {readFileSync,readdirSync,createReadStream,statSync} from 'node:fs'
import {join,dirname,extname,resolve,relative} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import {closedTest,telemetry} from './closed46.mjs'
export const closedVersion=46
import {installParty} from './party44.mjs'

const web=join(dirname(fileURLToPath(import.meta.url)),'web')
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css',
    '.flac':'audio/flac','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg',
    '.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.webp':'image/webp','.glb':'model/gltf-binary'}
export function results(file){
    const db=new DatabaseSync(file)
    db.exec(`PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS races (
          id TEXT PRIMARY KEY, finished INTEGER NOT NULL, track TEXT NOT NULL,
          laps INTEGER NOT NULL, action INTEGER NOT NULL, results TEXT NOT NULL
        ) STRICT`)
    const insert=db.prepare('INSERT INTO races VALUES(?,unixepoch(),?,?,?,?) ON CONFLICT(id) DO NOTHING')
    return {
        save(r){
            const rows=r.players.map(({id,place,time,earned,points})=>({id,place,time,earned,points:points+earned}))
            return insert.run(r.run,r.track,r.laps,+r.action,JSON.stringify(rows)).changes
        },
        check:()=>db.prepare('SELECT id FROM races LIMIT 1').get(),
        close:()=>db.close()
    }
}
export function config(env){
    const host=env.KERN_HOST||'127.0.0.1',port=Number(env.KERN_PORT||5345)
    const origin=env.KERN_ORIGIN||'http://'+host+':'+port
    const secure=new URL(origin).protocol==='https:'
    if(!Number.isInteger(port)||port<1||port>65535||new URL(origin).origin!==origin||
        !secure&&(!['127.0.0.1','localhost'].includes(host)||origin!==`http://${host}:${port}`))
        throw Error('Außerhalb von Loopback ist HTTPS mit expliziter Origin erforderlich')
    if(!['127.0.0.1','localhost'].includes(host)&&!env.KERN_DB)throw Error('KERN_DB fehlt')
    const tls=secure?{key:readFileSync(env.KERN_KEY),cert:readFileSync(env.KERN_CERT),minVersion:'TLSv1.2'}:null
    return {host,port,origin,tls,file:resolve(env.KERN_DB||'racing.sqlite'),password:env.KERN_ACCESS}
}
export async function listen({host='127.0.0.1',port=0,origin,tls,file=':memory:',password,closed,grace=20000,log=data=>console.log(JSON.stringify(data))}={}){
    if(!['127.0.0.1','localhost'].includes(host)&&(!tls||!origin?.startsWith('https://')||file===':memory:'))
        throw Error('Öffentliche Bindung erfordert TLS, Origin und Datenbank')
    if(file!==':memory:'&&!relative(web,file).startsWith('..'))throw Error('Datenbank im Webverzeichnis')
    const files=new Map()
    for(const name of readdirSync(web,{recursive:true})){
        const path=join(web,name)
        if(mime[extname(name)]&&statSync(path).isFile())files.set('/'+name.replaceAll('\\','/'),path)
    }
    const gate=closed===undefined?null:closedTest(closed,permit,!!tls)
    const metrics=telemetry()
    const db=results(file)
    const tickets=new Map(),limits=new Map()
    let draining=false,failed=false,rejected=0,saved=0,resumed=0,invalidInputs=0
    function permit(ip,cost){
        const t=Date.now()
        if(!limits.has(ip)&&limits.size>=4096)return false
        const bucket=limits.get(ip)??{at:t,left:60}
        bucket.left=Math.min(60,bucket.left+(t-bucket.at)/1000)
        bucket.at=t
        limits.set(ip,bucket)
        if(bucket.left<cost)return false
        bucket.left-=cost
        return true
    }
    const sweep=setInterval(()=>{
        const now=Date.now()
        for(const [key,t] of tickets)if(t.until<=now)tickets.delete(key)
        for(const [key,b] of limits)if(now-b.at>60000)limits.delete(key)
    },10000).unref()
    function trusted(req){
        return req.headers.host===new URL(origin).host&&req.headers.origin===origin
    }
    function issue(req,res){
        const ip=req.socket.remoteAddress
        if(draining||failed||tickets.size>=1024)return res.writeHead(503).end()
        if(!trusted(req)||req.headers['x-kern']!=='45')return res.writeHead(403).end()
        if(!permit(ip,2)){rejected++;return res.writeHead(429).end()}
        if(password){
            const actual=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+password)
            if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return res.writeHead(401).end()
        }
        const ticket=randomBytes(24).toString('hex')
        tickets.set(ticket,{ip,until:Date.now()+15000})
        res.end(ticket)
    }
    function admit(req){
        const ip=req.socket.remoteAddress
        const key=req.headers['sec-websocket-protocol']
        const t=tickets.get(key)
        if(gate&&!gate.authorized(req)||!permit(ip,1)||!trusted(req)||!t||t.ip!==ip||t.until<=Date.now()){
            rejected++;return false
        }
        tickets.delete(key)
        return true
    }
    const server=(tls?https:http)({...tls,requestTimeout:15000,headersTimeout:10000},(req,res)=>{
        res.setHeader('X-Content-Type-Options','nosniff')
        res.setHeader('Referrer-Policy','no-referrer')
        res.setHeader('Cache-Control','no-store')
        res.setHeader('X-Frame-Options','DENY')
        if(gate?.route(req,res,origin))return
        if(req.url==='/party-ticket'&&req.method==='POST')return issue(req,res)
        if(req.method!=='GET'&&req.method!=='HEAD')return res.writeHead(405).end()
        if(req.url==='/healthz'){
            try{db.check()}catch{failed=true}
            return res.writeHead(draining||failed?503:200,{'Content-Type':'application/json'})
                .end(JSON.stringify({ready:!draining&&!failed,...party.stats(),...(gate?metrics():{}),saved,resumed,rejected,invalidInputs}))
        }
        const key=req.url.split('?')[0],path=files.get(key==='/'?'/index.html':key)
        if(!path)return res.writeHead(404).end()
        res.setHeader('Content-Type',mime[extname(path)])
        if(req.method==='HEAD')return res.end()
        createReadStream(path).on('error',()=>res.destroy()).pipe(res)
    })
    server.maxConnections=512
    const party=installParty(server,{privateRooms:!!gate,admit,grace,permit,draining:()=>draining||failed,
        invalid(){invalidInputs++},
        event(type){if(type==='resume')resumed++;log({type})},
        save(room){
            try{saved+=db.save(room);log({type:'result',race:room.run,drivers:room.players.length})}
            catch(err){failed=true;log({type:'storage-error',code:err.code});throw err}
        }})
    server.listen(port,host)
    await once(server,'listening')
    origin??=(tls?'https://':'http://')+host+':'+server.address().port
    log({type:'listening',origin})
    let closing
    async function shutdown(ms){
        draining=true
        log({type:'drain',...party.stats()})
        const end=Date.now()+ms
        while(party.stats().active&&Date.now()<end)await new Promise(r=>setTimeout(r,100))
        log({type:'shutdown',...party.stats()})
        clearInterval(sweep)
        party()
        const closed=once(server,'close')
        server.close()
        server.closeAllConnections()
        await closed
        db.close()
    }
    return {origin,close:(ms=0)=>closing??=shutdown(ms)}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main()
export async function main(){
    const instance=await listen(config(process.env))
    for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>instance.close(16*60000))
}
