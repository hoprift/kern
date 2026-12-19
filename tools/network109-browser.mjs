// Two isolated browser contexts, each with its own WASM, storage and loopback socket.
// Inject loss above WebSocket. Preserve delivery order and never log resume tokens.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {loadNodeRuntime} from './node-runtime.ts'
import {trialSession,step,trialRules} from '../packages/engine-runtime/src/network.ts'
import {compareReplays} from '../packages/engine-runtime/src/replay-compare.ts'
import {runReplay} from '../packages/engine-runtime/src/replay.ts'

const scene=process.argv.includes('--character')?'character':'racing'
const hz=process.argv.includes('--120')?120:60
const rules=trialRules(scene,hz), end=rules.countdownTicks+rules.limitTicks
const rt=await loadNodeRuntime()
const browser=await chromium.launch({
    executablePath:process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args:['--enable-gpu','--use-angle=d3d11','--disable-background-timer-throttling','--disable-renderer-backgrounding'],
})
const errors=[]
async function client(guest) {
    const page=await browser.newPage({viewport:{width:1440,height:840}})
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(({guest,end,hz})=>{
        const log=window.probe={seats:[],history:[],lostEnd:0,commands:0,repairs:0}
        window.WebSocket=class extends WebSocket {
            send(data) {
                if(!this.url.endsWith('/kern-room')) return super.send(data)
                if(data.byteLength===10 && guest && ++log.commands%7===0) return
                if(typeof data==='string' && JSON.parse(data).type==='resync') log.repairs++
                setTimeout(()=>{if(this.readyState===1) super.send(data)},guest?65:20)
            }
            set onmessage(handler) {
                if(!this.url.endsWith('/kern-room')) {super.onmessage=handler;return}
                let chain=Promise.resolve(),i=0
                super.onmessage=e=>{
                    const ready=new Promise(resolve=>setTimeout(resolve,guest?[40,95,55][i++%3]:20))
                    chain=chain.then(()=>ready).then(()=>{
                        if(this.readyState!==1) return
                        if(typeof e.data==='string') {
                            const msg=JSON.parse(e.data)
                            if(msg.type==='seat') {
                                log.seats.push(msg.index)
                                log.history=[]
                                window.disconnectTest=()=>this.close()
                            }
                        } else if(e.data.byteLength!==13) {
                            const v=new DataView(e.data)
                            const tick=v.getUint32(0,true),base=v.getUint32(4,true)&0x7fffffff
                            if(guest && tick>=hz*3 && !log.gap){log.gap=true;return}
                            if(guest && tick===end && log.lostEnd<2){log.lostEnd++;return}
                            if(log.history.length===2*base) log.history.push(...new Uint8Array(e.data,24))
                            log.tick=tick
                            log.hash=v.getBigUint64(8,true).toString(16).padStart(16,'0')
                        }
                        handler(e)
                    })
                }
            }
        }
    },{guest,end,hz})
    await page.goto('http://127.0.0.1:5173/'+(scene==='racing'?'sprint':'parcours')+'.html?net')
    await page.locator('#create').waitFor()
    return page
}
function replay(bytes) {
    const game=trialSession(rt,scene,2,hz)
    try {
        game.record()
        for(let i=0;i<bytes.length;i+=2)
            step(game,Uint16Array.from(bytes.slice(i,i+2),b=>(b&127)|((b&128)<<3)))
        return game.save()
    } finally { game.dispose() }
}
async function shot(page,name) {
    if(!process.argv.includes('--shots')) return
    mkdirSync('.engine/phase109',{recursive:true})
    await page.screenshot({path:'.engine/phase109/'+scene+'-'+name+'.png'})
}
try {
    const [a,b]=await Promise.all([client(false),client(true)])
    await a.selectOption('#hz',String(hz))
    await a.click('#create')
    await a.waitForFunction(()=>window.probe.seats.length)
    await b.fill('.rooms input[aria-label="Raumcode"]',(await a.locator('.rooms h2').innerText()).split(' ')[1])
    await b.click('#join')
    for(const page of [a,b]) await page.click('#ready')
    await a.click('#start')
    await b.waitForFunction(h=>window.probe.tick>=4*h,hz)
    await b.keyboard.down('w')
    await b.waitForFunction(h=>window.probe.tick>=h*5 && window.probe.repairs>0,hz)
    await shot(b,'Start')
    await b.evaluate(()=>window.disconnectTest())
    await b.waitForFunction(()=>window.probe.seats.length===2 && document.querySelector('.rooms').hidden)
    await b.keyboard.up('w')
    // Keep the host at the start so the round ends at the exact timeout tick.
    await b.waitForFunction(h=>window.probe.tick>=h*8,hz)
    await shot(b,'Resume')
    await shot(a,'Host')
    for(const page of [a,b]) await page.waitForSelector('#netstats[data-state="done"]',{timeout:45000})
    const [host,guest]=await Promise.all([a,b].map(p=>p.evaluate(()=>({...window.probe,confirmed:document.querySelector('#netstats').dataset.hash}))))
    assert.deepEqual(errors,[])
    console.log({host:host.tick,guest:guest.tick,lost:guest.lostEnd,repairs:guest.repairs,commands:guest.commands})
    assert.deepEqual(guest.seats,[1,1])
    assert.match(await b.locator('#netstats').innerText(),/Neuabgleich [2-9]\/\d+ · Wieder verbunden 1/)
    assert.equal(guest.lostEnd,2)
    assert.ok(guest.repairs>=3 && guest.commands>=7)
    for(const c of [host,guest]) {
        assert.equal(c.tick,end)
        assert.equal(c.history.length,2*end)
        assert.equal(c.confirmed,host.hash)
    }
    const left=replay(host.history), right=replay(guest.history)
    const result=await compareReplays(rt,left,right)
    assert.ok(result.identical,JSON.stringify(result))
    const verified=runReplay(rt,left)
    assert.ok(verified.ok)
    assert.equal(verified.finalHash,host.hash)
    console.log({scene,hz,end,hash:host.hash,repairs:guest.repairs,compared:result.ticks.compared})
    await shot(b,'Ende')
    a.once('dialog',dialog=>dialog.accept())
    await a.click('#closeRoom')
} finally { await browser.close() }
