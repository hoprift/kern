import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {createServer} from '../../shooter/node_modules/vite/dist/node/index.js'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
mkdirSync(resolve(root,'.engine'),{recursive:true})
const capture=process.env.KERN_CAPTURE||''
if(!/^[a-z0-9_-]*$/i.test(capture))throw Error('Ungültiger Dateiname')
const profiles=process.argv.slice(2)
if(!profiles.length||profiles.some(p=>!['before','low','medium','high','ultra'].includes(p)))throw Error('Profil angeben')
const games=process.env.KERN_GAME?[process.env.KERN_GAME]:['racing','shooter']
if(games.some(g=>!['racing','shooter'].includes(g)))throw Error('Unbekanntes Spiel')
const full=process.env.KERN_FULLHD==='1'
const browser=await chromium.launch({executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:process.env.KERN_GPU==='1'?[...(full?['--disable-frame-rate-limit','--disable-gpu-vsync']:[]),'--enable-gpu','--use-angle=d3d11','--disable-software-rasterizer']:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
console.log(browser.version())
try{
 for(const game of games){
  const race=game==='racing'
  const dir=resolve(root,process.env.KERN_ARCHIVE==='1'?'.engine/phase63':'..',game)
  process.chdir(dir)
  const server=await createServer({root:dir,resolve:{preserveSymlinks:true},server:{fs:{allow:[dir,resolve(root,'..',game,'node_modules')]},host:'127.0.0.1',port:5283,hmr:false,watch:null},logLevel:'error'})
  try{
   await server.listen()
   for(const profile of profiles){
    const page=await browser.newPage({viewport:full?{width:1920,height:1080}:{width:960,height:600}})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('console',e=>{if(e.type()==='error'){console.error(e.text().slice(0,400));if(e.text().includes('WebGLProgram'))errors.push(e.text())}})
    page.setDefaultTimeout(75000)
    await page.addInitScript(({race,profile})=>{
     if(profile!=='before')localStorage.setItem(race?'apex-preferences-v1':'riptide.settings.v1',JSON.stringify({graphics:profile}))
     window.calls=0
     for(const key of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      const proto=WebGL2RenderingContext.prototype,fn=proto[key]
      proto[key]=function(...args){window.calls++;window.gl=this;return fn.apply(this,args)}
     }
    },{race,profile})
    if(process.env.KERN_GPU==='1')await page.addInitScript(()=>{
     const raf=window.requestAnimationFrame.bind(window)
     const pending=[],samples=[]
     let active=false,disjoint=0
     window.gpuStats={samples,get disjoint(){return disjoint}}
     window.requestAnimationFrame=callback=>raf(time=>{
      const g=window.gl
      if(!g||!window.measureGPU)return callback(time)
      const ext=g.getExtension('EXT_disjoint_timer_query_webgl2')
      if(!ext)return callback(time)
      if(g.getParameter(ext.GPU_DISJOINT_EXT)){
       disjoint++
       for(const q of pending)g.deleteQuery(q)
       pending.length=0
      }
      while(pending.length&&g.getQueryParameter(pending[0],g.QUERY_RESULT_AVAILABLE)){
       const q=pending.shift()
       samples.push(g.getQueryParameter(q,g.QUERY_RESULT)/1e6)
       g.deleteQuery(q)
      }
      const before=window.calls
      if(active||pending.length>24)return callback(time)
      const q=g.createQuery()
      active=true
      g.beginQuery(ext.TIME_ELAPSED_EXT,q)
      try{return callback(time)}finally{
       g.endQuery(ext.TIME_ELAPSED_EXT)
       active=false
       if(window.calls>before)pending.push(q)
       else g.deleteQuery(q)
      }
     })
    })
    await page.goto(server.resolvedUrls.local[0]+(race?'?track=alpine&opponents=none':''))
    if(race){
     await page.click('#start')
     await page.click('button[data-mode="classic"]')
     await page.waitForFunction(()=>kernPilot.status().ticks>60)
    }else{
     await page.click('#mode')
     await page.click('.lb-choice')
     if(profile!=='before'){
      await page.click('#options')
      await page.click('#rt-settings [data-close]')
     }
     await page.click('#play')
     await page.waitForSelector('.rt-score:visible')
    }
    const result=await page.evaluate(async longRun=>{
     const frame=()=>new Promise(requestAnimationFrame)
     const n=longRun?1200:window.gpuStats?180:60
     for(let i=0;i<(longRun?480:window.gpuStats?150:20);i++)await frame()
     window.measureGPU=true
     let last=await frame(),draws=0
     window.calls=0
     const times=[]
     const deadline=performance.now()+120000
     while(times.length<n){
      if(performance.now()>deadline)throw Error('No rendered frames')
      const t=await frame()
      if(window.calls){times.push(t-last);last=t;draws+=window.calls;window.calls=0}
     }
     window.measureGPU=false
     const gpu=window.gpuStats?.samples.sort((a,b)=>a-b)??[]
     const adapter=gl.getExtension('WEBGL_debug_renderer_info')
     return {adapter:adapter&&gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL),gpuMs:gpu[Math.floor(gpu.length/2)],gpu95:gpu[Math.ceil(gpu.length*.95)-1],samples:gpu.length,disjoint:window.gpuStats?.disjoint,fps:1000*n/times.reduce((a,b)=>a+b),p95:times.sort((a,b)=>a-b)[Math.ceil(n*.95)-1],calls:draws/n,size:[gl.drawingBufferWidth,gl.drawingBufferHeight]}
    },process.env.KERN_LONG==='1')
    console.log(JSON.stringify({game,profile,...result,errors}))
    await page.screenshot({path:resolve(root,'.engine',capture+game+'-'+profile+'.png')})
    if(profile!=='before'){
     const key=race?'apex-preferences-v1':'riptide.settings.v1'
     const selector=race?'#graphics':'#rt-settings select[name=graphics]'
     await page.evaluate(({key,selector,profile})=>{
      const control=document.querySelector(selector)
      if(!control||control.value!==profile)throw Error('Profile not loaded: '+profile)
      for(const value of ['low','ultra',profile]){
       control.value=value
       control.dispatchEvent(new Event('input',{bubbles:true}))
       if(JSON.parse(localStorage.getItem(key)).graphics!==value)throw Error('Profile not saved')
      }
     },{key,selector,profile})
    }
    if(capture==='post'){
     await page.evaluate(race=>{
      const control=document.querySelector(race?'#targetFps':'#rt-settings select[name=targetFps]')
      const key=race?'apex-preferences-v1':'riptide.settings.v1'
      for(const hz of ['120','30',race?'60':'0']){
       control.value=hz
       control.dispatchEvent(new Event('input',{bubbles:true}))
       if(String(JSON.parse(localStorage.getItem(key)).targetFps)!==hz)throw Error('Target FPS not saved')
      }
     },race)
    }
    await page.close()
    if(errors.length)throw Error(errors.join())
   }
  }finally{await server.close()}
 }
}finally{await browser.close()}
