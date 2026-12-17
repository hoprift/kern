import {runtime} from './start45.mjs'
import {WebSocket} from 'ws'
export async function start(options={}){
    const instance=await runtime.listen({grace:3000,...options})
    const {origin}=instance
    async function connect(){
        const res=await fetch(origin+'/party-ticket',{method:'POST',headers:{origin,'X-Kern':'45'}})
        if(!res.ok)throw Error('Ticket '+res.status)
        return new WebSocket(origin.replace('http:','ws:')+'/party-ws',await res.text(),{origin})
    }
    return {...instance,connect,resolvedUrls:{local:[origin+'/']},
        health:async()=>await (await fetch(origin+'/healthz')).json()}
}
