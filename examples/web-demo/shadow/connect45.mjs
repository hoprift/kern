// Injected into initParty. Keep the resume secret in this tab's memory only.
let invitation=new URLSearchParams(location.hash.slice(1)).get("invite")
let generation=0,secret,access,retry,started
function forget(){
    generation++
    clearTimeout(retry)
    invitation=secret=started=null
    send({type:'leave'})
}
async function dial(initial,attempt=0){
    const current=++generation
    clearTimeout(timeout)
    clearInterval(ping)
    const again=()=>{
        if(current!==generation)return
        clearTimeout(timeout)
        clearInterval(ping)
        if(!secret||attempt>=7)return leave('Verbindung zum Party-Server verloren. Bitte erneut verbinden.')
        status('Verbindung wird wiederhergestellt …')
        retry=setTimeout(()=>dial(null,attempt+1),Math.min(2000,300*2**attempt))
    }
    try{
        const headers={'X-Kern':'45'}
        if(access)headers.Authorization='Bearer '+access
        const response=await fetch('/party-ticket',{method:'POST',headers,signal:AbortSignal.timeout(3000)})
        if(current!==generation)return
        if(response.status===401&&initial){
            access=prompt('Zugangscode für diesen Server')
            if(access)return dial(initial)
            return status('Zugangscode erforderlich.')
        }
        if(!response.ok)throw Error('Ticket')
        const ticket=await response.text()
        if(current!==generation)return
        const s=socket=new WebSocket(endpoint(),ticket)
        timeout=setTimeout(()=>{if(socket===s)s.close()},4000)
        let last=performance.now()
        s.onopen=()=>{
            if(socket!==s)return
            send(initial??{type:'resume',code,token:secret})
            pingServer()
            ping=setInterval(()=>{
                if(performance.now()-last<12000)return pingServer()
                // Recover a half-open connection even if TCP has not timed out.
                socket=null
                s.close()
                again()
            },3000)
        }
        s.onmessage=e=>{
            if(socket!==s)return
            last=performance.now()
            const m=JSON.parse(e.data)
            if(m.type==='welcome'){
                if(!initial)game.resume(m.seq)
                invitation=m.invite;secret=m.token;attempt=0
            }
            if(m.type==='go')started=m.race
            if(m.type==='clock'){
                if(started!==m.race){started=m.race;receive({...m,type:'go'})}
                return
            }
            receive(m)
            if(!initial&&m.type==='room'&&m.phase==='loading'&&!preparing&&!mine()?.ready)
                send({type:'ready',race:m.race})
        }
        s.onclose=e=>{
            if(socket!==s)return
            if(e.code===1008)secret=null
            again()
        }
    }catch{again()}
}
