import {randomBytes,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'

const page=readFileSync(new URL('./test46.html',import.meta.url))
const lifetime=8*3600
export function closedTest(password,permit,secure){
    if(typeof password!=='string'||password.length<16)throw Error('Testzugang fehlt oder zu kurz')
    const sessions=new Map()
    const cookie='kern46_'+randomBytes(6).toString('hex')
    const expected=Buffer.from('Bearer '+password)
    function authorized(req){
        const value=req.headers.cookie?.split(/; */).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1)
        return sessions.get(value)>Date.now()
    }
    function route(req,res,origin){
        if(req.headers.host!==new URL(origin).host)return res.writeHead(403).end()
        const path=req.url.split('?')[0]
        if(path==='/test-login'&&req.method==='POST'){
            if(req.headers.origin!==origin)return res.writeHead(403).end()
            if(!permit('login:'+req.socket.remoteAddress,4))return res.writeHead(429).end()
            const actual=Buffer.from(req.headers.authorization||'')
            if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return res.writeHead(401).end()
            for(const [id,end] of sessions)if(end<=Date.now())sessions.delete(id)
            if(sessions.size>=512)return res.writeHead(503).end()
            const id=randomBytes(32).toString('hex')
            sessions.set(id,Date.now()+lifetime*1000)
            res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+lifetime+(secure?'; Secure':''))
            return res.writeHead(204).end()
        }
        const ok=authorized(req)
        if((path==='/test'||!ok&&path==='/')&&req.method==='GET'){
            return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
        }
        if(!ok)return res.writeHead(401).end()
    }
    return {route,authorized}
}

export function telemetry(){
    let cpu=process.cpuUsage(),at=performance.now(),percent=0
    return ()=>{
        const now=performance.now()
        if(now-at>=500){
            const elapsed=process.cpuUsage(cpu)
            percent=Math.round((elapsed.user+elapsed.system)/(now-at)/10)
            cpu=process.cpuUsage()
            at=now
        }
        return {cpu:percent,rss:Math.round(process.memoryUsage().rss/1048576)}
    }
}
