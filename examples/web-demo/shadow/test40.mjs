import assert from 'node:assert/strict'
import {chromium} from '../../../../racing/node_modules/playwright-core/index.mjs'
import {createServer} from 'vite'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../../../../racing/',import.meta.url))
const server=await createServer({root,configFile:false,envDir:false,optimizeDeps:{exclude:['@kern/runtime']},
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false,fs:{deny:['.env','.env.*','*.{crt,pem,key}','**/.git/**','**/.local/**','**/*.sqlite*']}},
    plugins:[{name:'test-motion-failure',enforce:'pre',transform(code,id){
        if(!id.endsWith('/driving.js'))return
        return 'let calls=0;\n'+code.replace('if(!kern.raceMotion(p))',
            "if(++calls===64&&!sessionStorage.getItem('tested')){sessionStorage.setItem('tested','1');throw Error('Teststopp')}if(!kern.raceMotion(p))")
    }}]})
await server.listen()
let browser
try{
    browser=await chromium.launch({
        executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling']
    })
    const page=await browser.newPage({viewport:{width:960,height:600}})
    page.setDefaultTimeout(90000)
    page.on('response',r=>{if(r.status()>=400)console.error(r.status(),r.url().slice(0,100))})
    page.on('pageerror',err=>console.error(err.message))
    await page.goto(server.resolvedUrls.local[0]+'?track=alpine&opponents=none',{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>globalThis.kernPilot?.status().reason==='idle')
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
