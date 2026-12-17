import {runtime} from './start45.mjs'
import {WebSocket} from 'ws'
export async function start(options={}){
    const closed=process.argv.includes('--closed')?'test-only-password-46':undefined
    const instance=await runtime.listen({grace:3000,closed,...options})
    const {origin}=instance
    const headers={origin,'X-Kern':'45'}
    if(closed){
        const res=await fetch(origin+'/test-login',{method:'POST',headers:{origin,Authorization:'Bearer '+closed}})
        headers.cookie=res.headers.get('set-cookie').split(';')[0]
    }
    async function connect(){
        const res=await fetch(origin+'/party-ticket',{method:'POST',headers})
        if(!res.ok)throw Error('Ticket '+res.status)
        return new WebSocket(origin.replace('http:','ws:')+'/party-ws',await res.text(),{origin,headers})
    }
    return {...instance,closed,connect,resolvedUrls:{local:[origin+'/']},
        health:async()=>await (await fetch(origin+'/healthz',{headers})).json()}
}
