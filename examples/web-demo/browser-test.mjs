// Run against the production build, in a disposable browser profile. No WebDriver dependency.
import {recoveryBrowser} from './recovery-browser.mjs'
import { checkNetwork } from './network-probe.mjs'
import { preview,createServer } from 'vite'
import {checkForma} from './forma-browser.mjs'
const dev=process.argv.includes('--forma-dev')
const only=dev||process.argv.includes('--forma')
import { mkdirSync, existsSync, readFileSync, writeFileSync, mkdtempSync, realpathSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { spawn } from 'node:child_process'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const browser = [
    process.env.KERN_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p))
if (!browser) throw Error('Set KERN_BROWSER to a Chromium executable')
if (!existsSync('dist/sprint.html')) throw Error('Run npm run build first')
const dir = resolve('../../.engine')
mkdirSync(dir, { recursive: true })
const file = join(dir, 'browser-last.json')
const previous = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
const reports = {}
const token = randomUUID()
let receive
// Injected only into a test route on this short-lived preview server.
async function checkPlayground() {
    const output = { scene: 'explore', ok: false }
    const wait = async (ready) => {
        const start = performance.now()
        while (!ready()) {
            if (performance.now() - start > 20000)
                throw Error(
                    document.querySelector('#status')?.textContent +
                        ' timeout ' +
                        String(ready) +
                        ' ' +
                        document.querySelector('#replay-controls .status')?.textContent
                )
            await new Promise((resolve) => setTimeout(resolve, 30))
        }
    }
    try {
        await wait(() => window.playground?.scene)
        const pg = window.playground
        const [record, stop, play] = document.querySelectorAll('#replay-controls button')
        record.click()
        await wait(() => pg.scene?.engine.raw.is_recording)
        pg.setRunning(false)
        const raw = pg.scene.engine.raw
        function run(n, y = 0, actions = 0) {
            raw.set_input(0, y, actions)
            for (let i = 0; i < n; i++) raw.step()
        }
        run(10)
        run(5, 0, 16)
        if (!raw.riding()) throw Error('Failed to enter')
        run(45, 1)
        run(100, 0, 1)
        run(1, 0, 16)
        if (raw.riding()) throw Error('Failed to exit')
        run(30, 1)
        const hash = raw.state_hash(),
            ticks = raw.tick
        stop.click()
        if (!localStorage.getItem('engine-playground-replay')) throw Error('Replay missing')
        play.click()
        await wait(() => pg.scene?.engine.raw.playback_status()[0])
        // Skip idle wall time on software renderers. Loading and playback use the actual UI.
        pg.scene.engine.raw.run_playback_to_end()
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const end = pg.scene.engine.raw
        if (hash !== end.state_hash() || end.playback_divergence() || end.tick !== ticks)
            throw Error('Valley mismatch')
        Object.assign(output, { ok: true, hash, ticks, checkpoints: end.playback_status()[4] })
    } catch (error) {
        output.error = String(error)
    }
    await fetch('/__kern_result', {
        method: 'POST',
        headers: { 'x-kern-test': new URLSearchParams(location.search).get('kern-test') },
        body: JSON.stringify(output),
    })
}

const launch=dev?createServer:preview
const server = await launch({
    server:{host:'127.0.0.1',port:5173,open:false},
    preview: { host: '127.0.0.1', port: 0, open: false },
    plugins: [
        {
            name: 'kern-probe',
            [dev?'configureServer':'configurePreviewServer'](s) {
                s.middlewares.use('/forma-test.html',(_,res)=>{
                    const html=readFileSync(dev?'index.html':'dist/index.html','utf8')
                    res.setHeader('Content-Type','text/html; charset=utf-8')
                    res.end(html.replace('<head>','<head><script>('+checkForma.toString()+')()</script>'))
                })
                s.middlewares.use('/network-test.html', (_,res)=>{
                    res.setHeader('Content-Type','text/html; charset=utf-8')
                    res.end('<!doctype html><body style="display:flex;flex-wrap:wrap"><script>('+checkNetwork.toString()+')()</script>')
                })
                s.middlewares.use('/valley-test.html', (_, res) => {
                    const html = readFileSync('dist/index.html', 'utf8')
                    res.setHeader('Content-Type', 'text/html; charset=utf-8')
                    res.end(
                        html.replace(
                            '</body>',
                            '<script>(' + checkPlayground.toString() + ')()</script></body>'
                        )
                    )
                })
                s.middlewares.use('/__kern_result', (req, res) => {
                    if (req.method !== 'POST' || req.headers['x-kern-test'] !== token) {
                        res.writeHead(403).end()
                        return
                    }
                    let data = ''
                    req.on('data', (chunk) => {
                        if (data.length < 30000) data += chunk
                    })
                    req.on('end', () => {
                        res.end('ok')
                        receive(data)
                    })
                })
            },
        },
    ],
})
if(dev)await server.listen()
const port = server.httpServer.address().port
try {
    for (const [page, scene, mode] of [
        ['forma-test','forma'],
        ['recovery','character','restore'],
        ['network-test', 'racing', 'network'],
        ['network-test', 'character', 'network'],
        ['network-test','racing','network120'],
        ['network-test','character','network120'],
        ['sprint', 'racing'],
        ['parcours', 'character'],
        ['sprint', 'racing', 'duo'],
        ['parcours', 'character', 'duo'],
        ['valley-test', 'explore'],
    ]) {
        if(only&&page!=='forma-test')continue
        const profile = mkdtempSync(join(realpathSync(tmpdir()), 'kern-trial-'))
        const output = new Promise((resolve) => {
            receive = resolve
        })
        const recovery=page==='recovery'?await recoveryBrowser(profile,token,receive):null
        const child = spawn(
            browser,
            [
                '--headless=new',
                ...(process.argv.includes('--trace-gl') ? ['--enable-logging=stderr'] : []),
                '--no-first-run',
                '--no-default-browser-check',
                '--disable-background-networking',
                '--enable-unsafe-swiftshader',
                '--use-angle=swiftshader',
                '--enable-precise-memory-info',
                '--window-size=960,640',
                '--user-data-dir=' + profile,
                'http://127.0.0.1:' +
                    (recovery?.port??port) +
                    '/' +
                    page +
                    '.html?scene=' +
                    scene +
                    (mode ? '&' + mode : '') +
                    '&kern-test=' +
                    token,
            ],
            { windowsHide: true, stdio: ['ignore','ignore','pipe'] }
        )
        child.stderr.on('data', data => {
            if (process.argv.includes('--trace-gl') && /WebGL|GL_INVALID|GL ERROR/i.test(String(data)))
                console.error(String(data))
        })
        let timer
        try {
            const data = await Promise.race([
                output,
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(Error(page + ' timed out')), page==='forma-test'?180000:90000)
                }),
                once(child, 'exit').then(([code]) => {
                    throw Error('Browser exited ' + code)
                }),
            ])
            const row = JSON.parse(data)
            if (row.scene !== scene || !row.ok) throw Error(data)
            if(page==='forma-test'){
                const {loadNodeRuntime}=await import('../../tools/node-runtime.ts')
                const {createKern}=await import('../../packages/engine-runtime/src/sdk.ts')
                const {fsFetch}=await import('../../packages/engine-runtime/test/fs-fetch.ts')
                const {exerciseMaps}=await import('./forma-probe.mjs')
                const node=await exerciseMaps(await createKern((await loadNodeRuntime()).wasm),JSON.parse(readFileSync('forma.config.json','utf8')).maps.filter(m=>m.manifestHash),fsFetch(process.cwd()))
                for(const visit of row.visits){
                    const ref=node[visit.id].rows.find(r=>r.tickRate===visit.hz)
                    if(ref.initial!==visit.initial||ref.end!==visit.end) throw Error('Rendered scene mismatch '+JSON.stringify(visit))
                }
            }
            const key = mode ? scene + '-' + mode : scene
            reports[key] = row
            const old = previous[key]
            const delta = {}
            if (old && old.browser === row.browser && String(old.viewport) === String(row.viewport)) {
                for (const key of [
                    'firstFrameMs',
                    'frameMedianMs',
                    'frameP95Ms',
                    'cpuMedianMs',
                    'wasmBytes',
                    'heapBytes',
                ])
                    if (old[key] && row[key] != null)
                        delta[key] = +((row[key] / old[key] - 1) * 100).toFixed(1)
            }
            console.log(JSON.stringify({ ...row, deltaPercent: delta }))
        } finally {
            recovery?.stop()
            clearTimeout(timer)
            if (child.exitCode === null) {
                const exited = once(child, 'exit')
                child.kill()
                await exited
            }
            // The browser exits before all Windows child processes release the profile.
            for(let attempt=0;existsSync(profile);attempt++){
                if (realpathSync(profile)!==profile) throw Error('Unexpected browser profile path')
                try{
                    await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:120})
                    break
                }catch(error){
                    if(attempt>=9 || !['EPERM','EBUSY','ENOTEMPTY','EACCES'].includes(error.code))throw error
                    await delay(500)
                }
            }
        }
    }
    writeFileSync(only?join(dir,dev?'forma-dev.json':'forma-prod.json'):file, JSON.stringify(reports, null, 2))
} finally {
    await server.close()
}
