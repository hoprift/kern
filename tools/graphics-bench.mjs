import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {createServer} from '../../shooter/node_modules/vite/dist/node/index.js'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

import {renderProbe,installProbe} from './render-probe.mjs'
const variant=process.env.KERN_DISABLE||''
const parts=process.env.KERN_PARTS==='1'
const root=fileURLToPath(new URL('../',import.meta.url))
mkdirSync(resolve(root,'.engine'),{recursive:true})
const capture=process.env.KERN_CAPTURE||''
if(!/^[a-z0-9_-]*$/i.test(capture))throw Error('Ungültiger Dateiname')
const profiles=process.argv.slice(2)
if(!profiles.length||profiles.some(p=>!['before','low','medium','high','ultra'].includes(p)))throw Error('Profil angeben')
const games=process.env.KERN_GAME?[process.env.KERN_GAME]:['racing','shooter']
if(games.some(g=>!['racing','shooter'].includes(g)))throw Error('Unbekanntes Spiel')
const action=process.env.KERN_ACTIVE==='1'
const full=process.env.KERN_FULLHD==='1'
const steady=process.env.KERN_STEADY==='1'
const mapTest=process.env.KERN_MAP_AB==='1'
const isolated=process.env.KERN_ISOLATED==='1'
const fixed=process.env.KERN_GRID==='1'
const durationMs=Number(process.env.KERN_SECONDS??4)*1000
if(!Number.isInteger(durationMs)||durationMs<4000||durationMs>30000)throw Error('Use 4-30 seconds')
const reference=process.env.KERN_REFERENCE==='67'?'67':process.env.KERN_REFERENCE==='66'?'66':process.env.KERN_REFERENCE==='65'?'65':'64'
const paired=process.env.KERN_PAIRED==='1'
if(parts&&(!action||paired||process.env.KERN_GPU!=='1'))throw Error('Use active, unpaired GPU runs for component measurements')
if(steady&&(action||mapTest||process.env.KERN_GPU!=='1'))throw Error('Steady runs require idle GPU measurement')
if(mapTest&&process.env.KERN_GPU!=='1')throw Error('Map A/B needs GPU timing')
if(mapTest&&(paired||action||games.length!==1||games[0]!=='racing'||process.env.KERN_ARCHIVE==='64'||process.env.KERN_ARCHIVE==='1'))throw Error('Use current idle Racing for map A/B')
const browser=await chromium.launch({executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:process.env.KERN_GPU==='1'?[...(full&&process.env.KERN_VSYNC!=='1'?['--disable-frame-rate-limit','--disable-gpu-vsync']:[]),'--enable-gpu','--use-angle=d3d11','--disable-software-rasterizer']:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
console.log(browser.version())
try{
 for(const game of games){
  const race=game==='racing'
  const runs=paired?profiles.flatMap((profile,i)=>(i%2?['0',reference]:[reference,'0']).map(archive=>({archive,list:[profile]}))):[{archive:process.env.KERN_ARCHIVE,list:profiles}]
  for(const {archive,list} of runs){
  const dir=resolve(root,archive==='1'?'.engine/phase63':archive==='64'?'.engine/phase64':archive==='67'?'.engine/phase67':archive==='66'?'.engine/phase66':archive==='65'?'.engine/phase65':isolated&&!race?'.engine/check66':'..',game)
  process.chdir(dir)
  const server=await createServer({root:dir,plugins:[...((parts||variant)?[renderProbe(race,variant,parts)]:[]),...(fixed&&race?[{
   name:'fixed-offline-grid',enforce:'pre',transform(code,id){
    if(id.endsWith('/fleet.js')){
     if(!code.includes('export function randomGrid(){'))throw Error('Missing grid generator')
     return code.replaceAll('Math.random()', 'drawRandom()').replace('export function randomGrid(){',
       'export function randomGrid(){let seed=66;const drawRandom=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)')
    }
    if(id.endsWith('/main.js')){
     const source='gridStyles[0]=crypto.getRandomValues(new Uint32Array(1))[0]'
     if(!code.includes(source))throw Error('Missing style generator')
     return code.replace(source,'gridStyles[0]=66')
    }
   }
  }]:[]),...(mapTest?[{
   name:'minimap-ab',enforce:'pre',transform(code,id){
    if(!id.endsWith('/main.js'))return
    if(!code.includes('function drawMap(dt){')||!code.includes('ctx.drawImage(mapBase'))throw Error('Map hook missing')
    return code.replace('function drawMap(dt){','function drawMap(dt){if(window.forceMap){ctx.clearRect(0,0,400,230);ctx.drawImage(mapBase,0,0);drawMarkers(ctx,mapXY,bots,player,startFlag);return}')
   }
  }]:[])],resolve:{preserveSymlinks:true},server:{fs:{allow:[dir,resolve(root,'..',game,'node_modules')]},host:'127.0.0.1',port:5283,hmr:false,watch:null},logLevel:'error'})
  try{
   await server.listen()
   for(const profile of list){
    const page=await browser.newPage({viewport:full?{width:1920,height:1080}:{width:960,height:600}})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('console',e=>{if(e.type()==='error'){console.error(e.text().slice(0,400));if(e.text().includes('WebGLProgram'))errors.push(e.text())}})
    page.setDefaultTimeout(75000)
    await page.addInitScript(({race,profile})=>{
     if(profile!=='before')localStorage.setItem(race?'apex-preferences-v1':'riptide.settings.v1',JSON.stringify({graphics:profile}))
     window.links=0
     const gl2=WebGL2RenderingContext.prototype,link=gl2.linkProgram
     gl2.linkProgram=function(program){
      window.links++
      return link.call(this,program)
     }
     window.calls=0
     window.multi=0
     // One extension call may submit several subdraws.
     const glProto=WebGL2RenderingContext.prototype,extension=glProto.getExtension
     const patched=new WeakSet()
     glProto.getExtension=function(name){
      const ext=extension.call(this,name)
      if(name==='WEBGL_multi_draw'&&ext&&!patched.has(ext)){
       patched.add(ext)
       for(const method of ['multiDrawArraysWEBGL','multiDrawElementsWEBGL','multiDrawArraysInstancedWEBGL','multiDrawElementsInstancedWEBGL']){
        const fn=ext[method]
        if(fn)ext[method]=function(...args){window.calls++;window.multi++;return fn.apply(this,args)}
       }
      }
      return ext
     }
     for(const key of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      const proto=WebGL2RenderingContext.prototype,fn=proto[key]
      proto[key]=function(...args){window.calls++;window.gl=this;return fn.apply(this,args)}
     }
    },{race,profile})
    if(parts)await page.addInitScript(installProbe)
    if(!parts&&process.env.KERN_GPU==='1')await page.addInitScript(()=>{
     const raf=window.requestAnimationFrame.bind(window)
     const pending=[],samples=[]
     let active=false,disjoint=0
     window.gpuStats={samples,cpu:[],get disjoint(){return disjoint},reset(){
      for(const q of pending)window.gl.deleteQuery(q)
      pending.length=samples.length=this.cpu.length=disjoint=0
     }}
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
      const start=performance.now()
      try{return callback(time)}finally{
       if(window.calls>before)window.gpuStats.cpu.push(performance.now()-start)
       g.endQuery(ext.TIME_ELAPSED_EXT)
       active=false
       if(window.calls>before)pending.push(q)
       else g.deleteQuery(q)
      }
     })
    })
    await page.goto(server.resolvedUrls.local[0]+(race?action?'?track=alpine':'?track=alpine&opponents=none':''))
    if(race){
     await page.click('#start')
     await page.click('button[data-mode="classic"]')
     await page.waitForFunction(()=>kernPilot.status().ticks>60)
     if(action&&!(await page.evaluate(()=>kernPilot.status().bots>0)))throw Error('Missing AI cars')
    }else{
     await page.click('#mode')
     await page.click('.lb-choice')
     if(profile!=='before'){
      await page.click('#options')
      await page.click('#rt-settings [data-close]')
     }
     await page.click('#play')
     await page.waitForSelector('.rt-score:visible')
     if(action)await page.waitForFunction(()=>!!document.pointerLockElement)
    }
    if(action){
     if(race)await page.waitForFunction(()=>kernPilot.status().ticks>=600)
     else await page.waitForTimeout(5000)
    }
    if(action){await page.keyboard.down(race?'w':'d');if(!race)await page.mouse.down()}
    if(steady||mapTest)await page.waitForTimeout(5000)
    for(const force of steady?[false,false,false]:mapTest?[true,false,false,true,true,false]:[false]){
    if(mapTest||steady)await page.evaluate(force=>{window.forceMap=force;window.gpuStats.reset()},force)
    const result=await page.evaluate(async ({longRun,action,durationMs})=>{
     const frame=()=>new Promise(requestAnimationFrame)
     const limit=longRun?1200:window.gpuStats?180:60
     for(let i=0;i<(action?2:longRun?480:window.gpuStats?150:20);i++)await frame()
     const prepared=window.links
     window.measureGPU=true
     let last=await frame(),draws=0
     window.calls=window.multi=0
     const times=[]
     const start=performance.now(),deadline=start+120000
     while(action?times.length<60||performance.now()-start<durationMs:times.length<limit){
      if(performance.now()>deadline)throw Error('No rendered frames')
      const t=await frame()
      if(window.calls){times.push(t-last);last=t;draws+=window.calls;window.calls=0}
     }
     window.measureGPU=false
     const gpu=window.gpuStats?.samples.sort((a,b)=>a-b)??[]
     const cpu=window.gpuStats?.cpu.sort((a,b)=>a-b)??[]
     times.sort((a,b)=>a-b)
     const n=times.length
     const tail=times.slice(-Math.ceil(n/100))
     const adapter=gl.getExtension('WEBGL_debug_renderer_info')
     return {prepared,lateLinks:window.links-prepared,durationMs:action?durationMs:0,...window.probe?.report(n),frames:n,multi:window.multi/n,p99:times[Math.ceil(n*.99)-1],over16:times.filter(t=>t>1000/60+.5).length/n,cpuMs:cpu[Math.floor(cpu.length/2)],cpu95:cpu[Math.ceil(cpu.length*.95)-1],oneLow:1000*tail.length/tail.reduce((a,b)=>a+b),adapter:adapter&&gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL),gpuMs:gpu[Math.floor(gpu.length/2)],gpu95:gpu[Math.ceil(gpu.length*.95)-1],samples:gpu.length,disjoint:window.gpuStats?.disjoint,fps:1000*n/times.reduce((a,b)=>a+b),p95:times[Math.ceil(n*.95)-1],calls:draws/n,size:[gl.drawingBufferWidth,gl.drawingBufferHeight]}
    },{longRun:process.env.KERN_LONG==='1',action,durationMs})
    if(race)result.race=await page.evaluate(()=>{const {ticks,bots}=kernPilot.status();return {ticks,bots}})
    if(action){await page.keyboard.up(race?'w':'d');if(!race)await page.mouse.up()}
    console.log(JSON.stringify({game,profile,capture,archive,action,variant,force,fixed:fixed&&race,...result,errors}))
    }
    await page.screenshot({path:resolve(root,'.engine',capture+(paired?archive:'')+game+'-'+profile+'.png')})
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
    if(process.env.KERN_CAP_TEST==='1'&&archive!=='65'){
     const readings=await page.evaluate(async race=>{
      const control=document.querySelector(race?'#cap':'#rt-settings select[name=cap]')
      const key=race?'apex-preferences-v1':'riptide.settings.v1'
      const readings=[]
      for(const hz of [60,120,144,0]){
       control.value=String(hz)
       control.dispatchEvent(new Event('input',{bubbles:true}))
       if(Number(JSON.parse(localStorage.getItem(key)).cap)!==hz)throw Error('Cap not persisted')
       const frame=()=>new Promise(requestAnimationFrame)
       await frame()
       const start=await frame()
       let now=start,n=0,callbacks=0,last=start
       const times=[]
       window.calls=0
       while(now-start<1800){
        now=await frame()
        callbacks++
        if(window.calls){times.push(now-last);last=now;n++}
        window.calls=0
       }
       const fps=n*1000/(now-start)
       if(!n||hz&&fps>hz+2)throw Error('Invalid paced rate '+hz+' '+fps)
       times.sort((a,b)=>a-b)
       readings.push({hz,fps,callbacks:callbacks*1000/(now-start),p95:times[Math.ceil(.95*n)-1]})
      }
      return readings
     },race)
     console.log('pacing',game,JSON.stringify(readings))
    }
    await page.close()
    if(errors.length)throw Error(errors.join())
   }
  }finally{await server.close()}
  }
 }
}finally{await browser.close()}
