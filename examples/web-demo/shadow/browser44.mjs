import assert from 'node:assert/strict'
import {chromium} from '../../../../racing/node_modules/playwright-core/index.mjs'
import {serve} from './server.mjs'

const online=process.argv.includes('--online')||process.argv.includes('--closed')
const server=online?await (await import('./probe45.mjs')).start():await serve('racing',0,true)
const errors=[]
let browser
try{
    browser=await chromium.launch({
        executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']
    })
    async function enter(name,code){
        const profile=await browser.newContext({viewport:{width:1024,height:690}})
        const p=await profile.newPage()
        // The isolated dev harness uses the raw, loopback-only party handler.
        if(!online)await p.route('**/party-ticket',route=>route.fulfill({body:'local-test'}))
        if(online)await p.addInitScript(()=>{
            const WS=window.WebSocket
            window.WebSocket=class extends WS{
                constructor(...args){super(...args);window.partySocket=this}
            }
        })
        p.setDefaultTimeout(90000)
        p.on('pageerror',e=>{errors.push(e.message);console.error(name,e.message)})
        p.on('websocket',socket=>{
            socket.on('framesent',({payload})=>{
                const m=JSON.parse(payload)
                if(m.type==='state'||m.pose||m.type==='finish')errors.push('client state')
                if(!['input','ping'].includes(m.type))console.log(name,m.type)
            })
            socket.on('framereceived',({payload})=>{
                const m=JSON.parse(payload)
                if(m.type==='error')errors.push(m.message)
            })
        })
        if(process.argv.includes('--finish')){
            // Drive the real input channel using the same controller as the solo test.
            await p.route(/\/main\.js(?:\?.*)?$/,async route=>{
                const response=await route.fetch()
                const source=(await response.text()).replace('function sample(){',`function sample(){
                    const {distance:d,x,v,lateral}=latest?.self??driver
                    const target=testRoad.forked(d)?(x>0?4.75:-4.75):testRoad.dirt(d)?(x< -1.6?-4.5:2.6):0
                    const error=testRoad.drivingTurn(d+v*.18,x)*v*v*.285+(x-target)*2.7+lateral*.35
                    const brake=+(v>brakeSpeed(d+9,x))
                    return {axis:Math.abs(error)>1?-Math.sign(error):0,gas:1-brake,brake,hand:false,nitro:false}
                `).replace('if(adaptive.available)drawFrame','if(adaptive.available&&(!online||mode!=="race"||performance.now()-lastDraw>800)&&(lastDraw=performance.now()))drawFrame')
                await route.fulfill({response,body:"import * as testRoad from '/route.js';let lastDraw=0;\n"+source})
            })
        }
        await p.goto(server.closed&&code?code:server.resolvedUrls.local[0]+'?track=alpine'+(code?'&party='+code:''),{waitUntil:'domcontentloaded'})
        if(server.closed){
            await p.locator('input[type=password]').fill(server.closed)
            await p.locator('form button').click()
        }
        await p.waitForFunction(()=>!!globalThis.kernPilot)
        if(!code)await p.locator('#partyOpen').click()
        await p.locator('#nickname').fill(name)
        await p.locator(code?'#joinParty':'#createParty').click()
        await p.locator('#roomCode').waitFor()
        return p
    }
    const a=await enter('Ada')
    if(server.closed){
        assert.match(await a.locator('#partyStatus').innerText(),/Einladungslink/)
        assert.match(await a.locator('#invite').inputValue(),/#invite=[0-9a-f]{48}$/)
    }
    const b=await enter('Ben',server.closed?await a.locator('#invite').inputValue():await a.locator('#roomCode').innerText())
    await a.locator('#partyAction').click()
    await a.locator('#partyReady').click()
    await b.locator('#partyReady').click()
    await a.locator('#partyStart').click()
    await Promise.all([a,b].map(async p=>{
        await p.waitForFunction(()=>kernParty.status().mode==='race')
        await p.keyboard.down('w')
        await p.waitForFunction(()=>kernParty.status().lastTick>=240&&kernParty.status().distance>1&&kernParty.status().ack>0)
        const state=await p.evaluate(()=>({net:kernParty.status(),pilot:kernPilot.status()}))
        console.log(JSON.stringify(state))
        assert.ok(state.pilot.authority==='kern'&&state.pilot.action)
        await p.keyboard.up('w')
    }))
    if(server.closed){
        const dashboard=await a.context().newPage()
        await dashboard.goto(server.origin+'/test')
        await dashboard.locator('#board').waitFor()
        await dashboard.waitForFunction(()=>document.querySelectorAll('strong')[3].textContent!=='–')
        console.log('Dashboard',await dashboard.locator('strong').allTextContents())
        assert.equal(await dashboard.locator('strong').first().innerText(),'2')
        await dashboard.close()
    }
    if(online){
        const before=await a.evaluate(()=>{window.partySocket.close(4001);return kernParty.status()})
        await a.waitForFunction(b=>kernParty.status().lastTick>b.lastTick+120&&kernParty.status().ack>b.ack,before)
        assert.equal((await server.health()).resumed,1)
    }
    if(process.argv.includes('--finish')){
        const ranks=await Promise.all([a,b].map(async p=>{
            await p.waitForFunction(()=>kernParty.status().mode==='end',null,{timeout:220000})
            const state=await p.evaluate(()=>kernParty.status())
            console.log('finish',JSON.stringify(state))
            assert.ok(state.finished)
            return state.rank
        }))
        assert.deepEqual(ranks.sort(),[1,2])
    }
    assert.deepEqual(errors,[])
}finally{
    await browser?.close()
    await server.close()
}
