import assert from 'node:assert/strict'
import {chromium} from '../../../../racing/node_modules/playwright-core/index.mjs'
import {serve} from './server.mjs'

// Only the isolated browser test supplies controls and advances the clock faster.
// Use the game's drive, recorder, replay transition and podium without seeking.
const harness=`
import * as testRoute from '/route.js'
globalThis.runOfflineLap=()=>{
 if(mode!=='race')throw Error(mode)
 const input=new Set()
 controls=input
 pilot.frame(driver,500,dt=>{
    const {distance:d,x,v,lateral}=driver
    const lane=testRoute.forked(d)?(x>0?4.75:-4.75):testRoute.dirt(d)?(x< -1.6?-4.5:2.6):0
    const error=testRoute.drivingTurn(d+v*.18,x)*v*v*.285+(x-lane)*2.7+lateral*.35
    input.clear()
    input.add(v>brakeSpeed(d+9,x)?'s':'w')
    if(Math.abs(error)>1)input.add(error>0?'a':'d')
    drive(dt)
    items?.launch()
 },()=>mode==='race')
 const replay=mode
 if(mode==='replay')setMode('end')
 return {replay,mode,rank,score:driver.score,splits:driver.lapTimes,finish:finishSolo?.().map(b=>b.finish),
    record:bestLap(course.id),ghost:loadGhost(course.id,false,length,bestLap(course.id))?.frames.length,
    result:$('result').textContent,status:pilot.status()}
}
`
const server=await serve('racing',0,true)
let browser
try{
    browser=await chromium.launch({
        executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling']
    })
    for(const action of [false,true]){
        const page=await browser.newPage({viewport:{width:1024,height:640}})
        page.setDefaultTimeout(90000)
        const errors=[]
        page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
        await page.route(/\/main\.js(?:\?.*)?$/,async route=>{
            const response=await route.fetch()
            await route.fulfill({response,body:(await response.text())+'\n'+harness})
        })
        await page.goto(server.resolvedUrls.local[0]+'?track=alpine&opponents='+(action?'medium':'none'),{waitUntil:'domcontentloaded'})
        await page.waitForFunction(()=>globalThis.runOfflineLap)
        await page.locator('#start').click()
        await page.locator('#more').click()
        await page.locator('button[data-mode="'+(action?'action':'classic')+'"]').click()
        await page.waitForFunction(()=>kernPilot.status().ticks>0)
        const result=await page.evaluate(()=>runOfflineLap())
        console.log(JSON.stringify(result))
        assert.equal(result.status.authority,'kern')
        assert.equal(result.replay,'replay')
        assert.equal(result.mode,'end')
        assert.equal(result.splits.length,2)
        assert.ok(result.result.length)
        if(action){
            assert.equal(result.finish.length,5)
            assert.ok(result.finish.every(t=>t>0))
            assert.equal(result.record,undefined)
        }else{
            assert.equal(result.record,Math.min(...result.splits))
            assert.ok(result.ghost>10)
        }
        assert.deepEqual(errors,[])
        await page.close()
    }
}finally{
    await browser?.close()
    await server.close()
}
