import assert from 'node:assert/strict'
import {chromium} from '../../../../racing/node_modules/playwright-core/index.mjs'
import {listen} from '../../../../racing/server/online.mjs'

const server=await listen()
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
        await page.goto((server.origin+'/')+'?track='+track,{waitUntil:'domcontentloaded'})
        await page.waitForFunction(()=>globalThis.kernPilot?.status().reason==='idle')
        const status=()=>page.evaluate(()=>kernPilot.status())
        await page.locator('#start').click()
        await page.locator('button[data-level="'+level+'"]').click()
        await page.locator('#more').click()
        await page.locator('button[data-mode="'+(level==='hard'?'action':'classic')+'"]').click()
        const initial=await status()
        console.log('grid',JSON.stringify(initial))
        assert.deepEqual([initial.track,initial.type,initial.bots,initial.authority],[track,type,5,'kern'])
        await page.keyboard.down('w')
        await page.waitForFunction(()=>kernPilot.status().ticks>=180||kernPilot.status().authority!=='kern')
        const before=await status()
        assert.equal(before.laps,2)
        assert.ok(before.ticks>=180&&before.authority==='kern',JSON.stringify(before))
        assert.equal(await page.locator('#pilot40').count(),0)
        assert.deepEqual(errors,[])
        console.log('drive',before)
        await page.close()
    }
    const page=await browser.newPage()
    await page.route(/engine_wasm_bg.*wasm/,r=>r.abort())
    await page.goto((server.origin+'/'),{waitUntil:'domcontentloaded'})
    await page.getByRole('alert').waitFor()
    assert.equal(await page.evaluate(()=>!!globalThis.kernPilot),false)
    console.log('SDK failure stopped')
}finally{
    await browser?.close()
    await server.close()
}
