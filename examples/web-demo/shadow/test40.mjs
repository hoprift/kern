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
    const page=await browser.newPage()
    page.setDefaultTimeout(90000)
    await page.goto(server.resolvedUrls.local[0]+'?track=alpine&opponents=none')
    await page.waitForFunction(()=>globalThis.kernPilot?.status().reason==='idle')
    await page.evaluate(()=>{
        const sdk=globalThis.kernRace
        let calls=0
        globalThis.kernRace={...sdk,raceMotion(packet){
            if(++calls===64)throw Error('Teststopp')
            return sdk.raceMotion(packet)
        }}
    })
    await page.locator('#start').click()
    await page.locator('button[data-mode="classic"]').click()
    await page.keyboard.down('w')
    await page.getByRole('alert').waitFor()
    const status=()=>page.evaluate(()=>kernPilot.status())
    const stopped=await status()
    assert.equal(stopped.ticks,63)
    assert.equal(stopped.reason,'Teststopp')
    assert.equal(stopped.authority,'stopped')
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    assert.deepEqual(await status(),stopped)
    await page.keyboard.up('w')
    await page.getByRole('button',{name:'Neu laden',exact:true}).click()
    await page.waitForFunction(()=>globalThis.kernPilot?.status().reason==='idle')
    assert.equal((await status()).ticks,0)
    console.log('Runtime stop and reload OK')
}finally{
    await browser?.close()
    await server.close()
}
