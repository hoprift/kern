import {readFileSync} from 'node:fs'
const client=readFileSync(new URL('./client44.mjs',import.meta.url),'utf8')
function patch(source,changes){
    let code=source.replaceAll('\r\n','\n')
    for(const [from,to,value] of changes){
        const a=code.indexOf(from),b=to?code.indexOf(to,a+from.length):a+from.length
        if(a<0||b<0||code.lastIndexOf(from)!==a)throw Error('Party-Adapter prüfen · '+from)
        code=code.slice(0,a)+value+code.slice(b)
    }
    return code
}
export function partyModule(source,online=false){
    if(online)source=patch(source,[
        ["  history.replaceState(null,'',u)",null,"  if(invitation)u.hash='invite='+invitation;else if(u.hash.startsWith('#invite='))u.hash=''\n  history.replaceState(null,'',u)"],
        ["room.players.length===1?'Teile deinen Link oder Code.",null,"room.players.length===1&&invitation?'Bitte den vollständigen Einladungslink teilen.':room.players.length===1?'Teile deinen Link oder Code."],
        [' const old=socket',null,' forget()\n  const old=socket'],
        [' function connect(type){',null,readFileSync(new URL('./connect45.mjs',import.meta.url),'utf8')+'\n function connect(type){'],
        ['  const s=socket=new WebSocket(endpoint())','\n }\n function setup', '  dial({type,name,code:key,invite:invitation,...game.config()})']
    ])
    return patch(source,[
        ['const endpoint=', 'export function initParty', "const endpoint=()=> (location.protocol==='https:'?'wss://':'ws://')+location.host+'/party-ws'\n"],
        ["   if(m.type==='impact'",'  }\n }\n function saveName', "   if(m.type==='frame')game.frame(m)\n"],
        ['  item(event){','\n }\n}',"  input(data){if(socket?.readyState!==WebSocket.OPEN)return false;send({...data,type:'input',race:room.race});return true}"]
    ])
}
export function raceModule(source){
    return `import {actionRows as partyRows} from './action-rows.js'
`+patch(source,[
        ['let controls=keys',null,`let controls=keys
const net44=createNetworkRace()
globalThis.kernParty=Object.freeze({status:net44.status})`],
        [" items=actionRace(driver,bots,online?event=>party.item(event):null)",null,
         " items=online?net44.inventory():actionRace(driver,bots,null)"],
        [" pilot.begin(driver)",null," pilot.begin(driver)\n if(online)return net44.step()"],
        [" if(online){networkStep(dt,goal);updateDraft(driver,bots,dt)}"," marks(driver)",
         " advanceBots(bots,driver,elapsed,dt,goal)\n rank=offlineField(driver,bots,goal)\n items?.step(dt)\n"],
        ["function networkStep(dt,goal){","function interpolateField",""],
        [" item(message){items?.receive(message)}"," update(room,id){"," resume(seq){net44.resume(seq)}, frame(message){net44.receive(message)},\n"],
        ['  driver.id=id',null,'  driver.id=id;net44.reset()'],
        ['  count=online?',null,'  if(online)net44.count()\n  count=online?'],
        ['pilot.render(driver,()=>render(t))',null,'pilot.render(driver,()=>net44.render(()=>render(t)))']
    ])+'\n'+client
}
