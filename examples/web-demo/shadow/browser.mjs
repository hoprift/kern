import assert from 'node:assert/strict'
import { chromium } from '../../../../shooter/node_modules/playwright/index.mjs'
import { serve } from './server.mjs'
import { checkArenas } from './arenas.mjs'
import { checkDriving } from './driving.mjs'
import {writeFileSync} from 'node:fs'

const game=process.argv[2]
const server=await serve(game)
function stage(step){
    writeFileSync(new URL('../../../.engine/probe-'+game+'.json',import.meta.url),JSON.stringify({step}))
}
stage('server')
let browser
try {
    browser=await chromium.launch({executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling']})
    if(game==='shooter')await checkArenas(browser,server.resolvedUrls.local[0])
    else await checkDriving(browser,server.resolvedUrls.local[0])
    const page=await browser.newPage({viewport:{width:720,height:480},reducedMotion:'reduce'})
    stage('page')
    const failures=[]
    page.on('pageerror',err=>{failures.push(err.message);console.error(err.message)})
    page.on('console',msg=>{if(msg.type()==='error'||msg.text().startsWith('Kern'))console.log(msg.text().slice(0,200))})
    page.on('requestfailed',req=>{if(req.url().includes('__kern32'))console.error(req.url(),req.failure())})
    const read=()=>page.evaluate(()=>globalThis.kernProbe?.report())
    async function wait(fn){
        try{await page.waitForFunction(fn,null,{timeout:90000})}
        catch(error){console.error(await read(),await page.locator('body').innerText().then(x=>x.slice(0,360)));throw error}
    }
    await page.goto(server.resolvedUrls.local[0]+'?kern=1',{waitUntil:'domcontentloaded',timeout:90000})
    stage('loaded')
    await wait(()=>globalThis.kernProbe?.report().status==='ready')
    stage('ready')
    console.log('SDK ready',await read())
    if(game==='racing'){
        await page.locator('#start').click({timeout:60000})
        stage('start')
        await page.locator('button[data-mode="classic"]').click({timeout:60000})
        stage('classic')
        await page.keyboard.down('w')
        await wait(()=>kernProbe.report().ticks>=60)
        await page.keyboard.down('d')
        await wait(()=>kernProbe.report().ticks>=120)
        await page.keyboard.up('d')
    }else{
        await page.locator('#play').click({timeout:60000})
        stage('play')
        // The game clears keys during spawn. Wait for the first live movement
        // samples, then require an actual sprint before starting the slide.
        await wait(()=>!!document.pointerLockElement && kernProbe.report().ticks>=12)
        await page.keyboard.down('w')
        await page.keyboard.down('Shift')
        // The client may have advanced during pointer lock or key delivery.
        const advance=async count=>{
            // Pointer lock can resolve before the first worker reply.
            await wait(()=>Number.isFinite(kernProbe.report().ticks))
            const target=(await read()).ticks+count
            await page.waitForFunction(t=>kernProbe.report().ticks>=t,target,{timeout:90000})
        }
        await wait(()=>kernProbe.report().features?.sprint>0)
        await advance(60)
        stage('sprint')
        await page.keyboard.down('c')
        await advance(40)
        await page.keyboard.up('c')
        await page.keyboard.up('Shift')
        await page.keyboard.up('w')
        await advance(100)
        await page.keyboard.down('Space')
        await advance(30)
        await page.keyboard.up('Space')
        await advance(120)
        const {features,boxes}=await read()
        assert.ok(boxes>0 && features.sprint && features.slide && features.air,JSON.stringify(await read()))
    }
    stage('active')
    const active=await read()
    console.log('active',JSON.stringify(active))
    assert.ok(active.ticks>0&&Number.isFinite(active.maxDeltaM))
    if(game==='racing')assert.ok(active.trafficTicks>0)
    assert.equal((await read()).status,'running')
    await page.evaluate(()=>kernProbe.stop())
    const stopped=await read()
    await page.waitForTimeout(600)
    assert.equal((await read()).ticks,stopped.ticks)
    await page.evaluate(()=>kernProbe.start())
    await wait(()=>kernProbe.report().ticks>=12)
    console.log('restart',JSON.stringify(await read()))
    // One uninterrupted task prevents replies from draining the queue.
    const overloaded=await page.evaluate(async game=>{
        const driving=game==='racing'
        const actor=driving?(await import('/driving.js')).newDriver():(await import('/movement.js')).createMovement([])
        const route=driving?await import('/route.js'):null
        const extra=route?.roadPoint||[]
        for(let i=0;i<65;i++){
            const s=kernProbe.before(actor,new Set(),1/120,route?.course.id||'solo',extra,0,0)
            kernProbe.after(s,actor,extra)
        }
        return kernProbe.report()
    },game)
    assert.equal(overloaded.status,'overload')
    assert.equal(overloaded.pending,0)
    await page.route('**/__kern32/worker.js*',route=>route.abort())
    await page.evaluate(()=>kernProbe.start())
    await wait(()=>kernProbe.report().status==='worker-error')
    console.log('fallback',await read())
    if(game==='racing'){
        const time=await page.locator('#time').innerText()
        await page.waitForFunction(t=>document.getElementById('time').textContent!==t,time)
    }else{
        const ammo=await page.locator('.rt-ammo').innerText()
        await page.mouse.click(360,240)
        await page.waitForFunction(t=>document.querySelector('.rt-ammo')?.textContent!==t,ammo)
    }
    stage('fallback')
    assert.deepEqual(failures,[])
    console.log('verified',JSON.stringify({game,active,stop:true,restart:true,overload:true,fallback:true}))
} finally {
    await browser?.close()
    await server.close()
}
