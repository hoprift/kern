import assert from 'node:assert/strict'
import {chromium} from '../../../../shooter/node_modules/playwright/index.mjs'
import {serve} from './server.mjs'

const server=await serve('racing',0,true)
let browser
try{
    browser=await chromium.launch({
        executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling']
    })
    for(const [track,type,level] of [['coast2','rally','easy'],['mesa','muscle','hard'],['alpine','surf','medium']]){
        const page=await browser.newPage({viewport:{width:1024,height:640}})
        page.setDefaultTimeout(90000)
        const errors=[]
        page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
        // Isolated browser storage, matching a saved selection in Racing's garage.
        await page.addInitScript(type=>localStorage.setItem('apex-rush-garage',JSON.stringify({type})),type)
        await page.goto(server.resolvedUrls.local[0]+'?track='+track+'&pilot=1',{waitUntil:'domcontentloaded'})
        await page.waitForFunction(()=>globalThis.kernPilot?.status().reason==='idle')
        const status=()=>page.evaluate(()=>kernPilot.status())
        await page.locator('#start').click()
        await page.locator('button[data-level="'+level+'"]').click()
        await page.locator('button[data-mode="classic"]').click()
        const initial=await status()
        console.log('grid',JSON.stringify(initial))
        assert.deepEqual([initial.track,initial.type,initial.bots,initial.authority],[track,type,5,'kern'])
        await page.keyboard.down('w')
        await page.waitForFunction(()=>kernPilot.status().trafficTicks>=180||kernPilot.status().authority!=='kern')
        const before=await status()
        assert.equal(before.trafficTicks,before.ticks)
        assert.ok(before.trafficTicks>=180&&before.authority==='kern',JSON.stringify(before))
        await page.locator('#pilot40').click()
        const paused=await status()
        assert.equal(paused.reason,'manual')
        await page.waitForFunction(t=>kernPilot.status().trafficTicks>t+24,paused.trafficTicks)
        assert.equal((await status()).published,paused.published)
        await page.locator('#pilot40').click()
        await page.waitForFunction(t=>kernPilot.status().published>t+24,paused.published)
        await page.keyboard.up('w')
        const end=await status()
        console.log('drive',JSON.stringify(end))
        assert.equal(end.authority,'kern')
        assert.deepEqual(errors,[])
        await page.close()
    }
}finally{
    await browser?.close()
    await server.close()
}
