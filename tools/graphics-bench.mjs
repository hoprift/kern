import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {createServer} from '../../shooter/node_modules/vite/dist/node/index.js'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
mkdirSync(resolve(root,'.engine'),{recursive:true})
const profiles=process.argv.slice(2)
if(!profiles.length||profiles.some(p=>!['before','low','medium','high','ultra'].includes(p)))throw Error('Profil angeben')
const games=process.env.KERN_GAME?[process.env.KERN_GAME]:['racing','shooter']
if(games.some(g=>!['racing','shooter'].includes(g)))throw Error('Unbekanntes Spiel')
const browser=await chromium.launch({executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
console.log(browser.version())
try{
 for(const game of games){
  const race=game==='racing'
  const dir=resolve(root,'..',game)
  process.chdir(dir)
  const server=await createServer({root:dir,server:{host:'127.0.0.1',port:5283,hmr:false,watch:null},logLevel:'error'})
  try{
   await server.listen()
   for(const profile of profiles){
    const page=await browser.newPage({viewport:{width:960,height:600}})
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
    const result=await page.evaluate(async()=>{
     const frame=()=>new Promise(requestAnimationFrame)
     for(let i=0;i<20;i++)await frame()
     let last=await frame(),draws=0
     window.calls=0
     const times=[]
     const deadline=performance.now()+120000
     while(times.length<60){
      if(performance.now()>deadline)throw Error('No rendered frames')
      const t=await frame()
      if(window.calls){times.push(t-last);last=t;draws+=window.calls;window.calls=0}
     }
     return {fps:60000/times.reduce((a,b)=>a+b),p95:times.sort((a,b)=>a-b)[56],calls:draws/60,size:[gl.drawingBufferWidth,gl.drawingBufferHeight]}
    })
    console.log(JSON.stringify({game,profile,...result,errors}))
    await page.screenshot({path:resolve(root,'.engine',game+'-'+profile+'.png')})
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
    await page.close()
    if(errors.length)throw Error(errors.join())
   }
  }finally{await server.close()}
 }
}finally{await browser.close()}
