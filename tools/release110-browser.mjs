import assert from 'node:assert/strict'
import {join} from 'node:path'
import {chromium} from '../../shooter/node_modules/playwright/index.mjs'

const browser=await chromium.launch({
    executablePath:process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args:['--enable-gpu','--use-angle=d3d11'],
})
try {
    const page=await browser.newPage({viewport:{width:1600,height:900}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto('http://127.0.0.1:5173/?scene=sandbox')
    await page.selectOption('#scene-settings select:has(option[value="wall"])','load')
    await page.selectOption('#load-count','5000')
    await page.waitForFunction(()=>window.playground.scene?.engine.raw.entity_count===5001)
    await page.selectOption('#load-detail','auto')
    const environment=await page.evaluate(()=>{
        const gl=window.playground.viewport.renderer.getContext()
        const ext=gl.getExtension('WEBGL_debug_renderer_info')
        return {gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
            size:[gl.drawingBufferWidth,gl.drawingBufferHeight]}
    })
    const runs=[]
    for(const mode of ['moving','contacts']) {
        await page.selectOption('#load-mode',mode)
        await page.waitForFunction(n=>window.playground.scene?.engine.raw.entity_count===n,mode==='moving'?5001:5000)
        for(let i=0;i<3;i++) {
            const row=await page.evaluate(async()=>{
                const app=window.playground
                app.reset()
                await app.measure(10)
                const raw=app.scene.engine.raw
                const start=performance.now()
                raw.step()
                const firstTickMs=performance.now()-start
                const contacts=raw.contacts
                app.setRunning(true)
                await app.measure(30)
                const begin=raw.tick
                const metrics=await app.measure(720)
                app.setRunning(false)
                return {firstTickMs,contacts,begin,end:raw.tick,hz:raw.tick_rate,...metrics}
            })
            assert.ok(row.end-row.begin>=120 && row.hz===60 && row.frames===720)
            assert.equal(row.entities,mode==='moving'?5001:5000)
            if(mode==='contacts') assert.ok(row.contacts>0)
            runs.push({mode,...row})
        }
        if(process.argv[2]) await page.screenshot({path:join(process.argv[2],mode+'.png')})
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({browser:browser.version(),...environment,runs}))
} finally { await browser.close() }
