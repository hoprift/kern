import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase122'
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-gpu','--use-angle=d3d11']})
try {
  const p=await browser.newPage({viewport:{width:1600,height:900}})
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  const wait=async title=>p.waitForFunction(t=>window.playground?.scene?.replayMeta?.().game?.title===t,titles(title),{timeout:12000})
  const titles=id=>examples[id]?.title??id
  async function step(n,...keys) {
    for(const k of keys) await p.keyboard.down(k)
    const s=await p.evaluate(n=>{
      const a=window.playground
      for(let i=0;i<n;i++)a.step()
      const state=new Uint32Array(9)
      a.scene.engine.raw.game_state(state)
      return [...state]
    },n)
    for(const k of keys) await p.keyboard.up(k)
    console.log(keys,n,s.join(','))
    return s
  }
  async function shot(name,position,look) {
    if(!process.argv.includes('--shots'))return
    mkdirSync(path,{recursive:true})
    const hide=await p.addStyleTag({content:'#viewport {position:fixed!important; inset:0!important; width:100vw!important;height:100vh!important;z-index:9999} #viewport > :not(canvas):not(.game-panel){display:none!important}'})
    await p.evaluate(async ({position,look})=>{
      const {viewport:v,measure}=window.playground
      v.setCameraMode('orbit')
      v.camera.position.fromArray(position)
      v.controls.target.fromArray(look)
      v.camera.fov=49
      v.camera.updateProjectionMatrix()
      v.controls.update()
      await measure(10)
    },{position,look})
    await p.screenshot({path:path+'/'+name+'.png'})
    await hide.evaluate(n=>n.remove())
  }
  await p.goto('http://127.0.0.1:5173/?scene=game')
  await wait('vault')
  async function generate(prompt,title){
    await p.fill('#game-prompt',prompt)
    await p.click('#game-generate')
    await wait(title)
    await p.evaluate(()=>window.playground.measure(8))
    const result=await p.innerText('#game-report')
    assert.match(result,/Sieg und Replay bestätigt/)
    console.log(title,result)
    return result
  }
  await generate('Sammle drei Energiekerne und entkomme fünf Robotern in 90 Sekunden.','Flucht aus Sektor 7')
  await step(36,'w')
  await shot('Sektor',[4.1,3.8,3.2],[0,1.3,-7])
  if(process.argv.includes('--shots'))await p.screenshot({path:path+'/Playground.png'})
  await p.fill('#game-prompt','Sammle drei Sterne in 1 Sekunde')
  await p.click('#game-generate')
  await p.getByText(/Spiel nicht übernommen/).waitFor({timeout:4000})
  assert.equal((await step(1))[1],37)
  await generate('Sammle drei Münzen und meide zwei Lavafelder','Glutlauf')
  await shot('Parcours',[-3.4,5.1,5],[0,.8,-6])
  const result=await generate('Autorennen mit fünf Checkpoints in 3 Sekunden','Neon-Rallye')
  assert.match(result,/verkürzt/)
  await step(57,'w')
  await shot('Rallye',[-3.9,1.75,0],[0,.95,6])
  assert.equal((await step(120,'w'))[0],1)
  const download=p.waitForEvent('download')
  await p.getByText('Bot-Replay speichern').click()
  const file=await download
  assert.ok((await file.path()))
  await p.locator('#replay-controls input[type=file]').setInputFiles(await file.path())
  await p.waitForFunction(()=>window.playground.scene?.engine.raw.playback_status()[0],null,{timeout:5000})
  await p.evaluate(()=>{
    const a=window.playground
    a.setRunning(false)
    a.scene.engine.raw.advance_playback(500)
  })
  assert.equal(await p.evaluate(()=>window.playground.scene.engine.raw.playback_divergence()),'')
  assert.deepEqual(errors,[])
} finally {await browser.close()}
