// Compare the two real captures at identical viewport and settings.
import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const browser=await chromium.launch({executablePath:process.env.KERN_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
try{
 const page=await browser.newPage()
 const current=process.env.KERN_STILL==='66'
 const phase68=process.env.KERN_STILL==='68'
 const phase67=phase68||process.env.KERN_STILL==='67'
 const still=phase67||current||process.env.KERN_STILL==='1'
 const games=still&&!current?[phase67&&process.env.KERN_GAME==='shooter'?'shooter':'racing']:['racing','shooter']
 for(const game of games)for(const profile of still?['low']:['low','medium','high','ultra']){
  const pair=(phase68?['idle6867','idle680']:phase67?['idle6766','idle670']:current?['stand65','stand66']:still?['still6564','still650']:['pre','post']).map(prefix=>{
   const data=readFileSync(new URL('../.engine/'+prefix+game+'-'+profile+'.png',import.meta.url))
   return 'data:image/png;base64,'+data.toString('base64')
  })
  const result=await page.evaluate(async ({urls,still})=>{
   const canvas=document.createElement('canvas')
   const ctx=canvas.getContext('2d',{willReadFrequently:true})
   const w=canvas.width=still?1920:960
   const h=canvas.height=still?1080:600
   const images=[]
   for(const url of urls){
    const img=new Image()
    img.src=url
    await img.decode()
    if(img.width!==w||img.height!==h)throw Error('Unexpected image size')
    ctx.drawImage(img,0,0)
    images.push(ctx.getImageData(0,0,w,h).data)
   }
   const [a,b]=images
   let sum=0,large=0
   for(let i=0;i<a.length;i+=4){
    const error=(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3
    sum+=error
    if(error>32)large++
   }
   return {mean:sum/(w*h),largeFraction:large/(w*h)}
  },{urls:pair,still})
  console.log({game,profile,...result})
  // Allow animated HUD, smoke and moving targets. Review all frames visually too.
  assert.ok(result.mean<8&&result.largeFraction<.08,'Review visual changes in '+game+' '+profile)
 }
}finally{await browser.close()}
