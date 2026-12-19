import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase148'
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-gpu','--use-angle=d3d11']})
try {
  const p=await browser.newPage({viewport:{width:1600,height:900}})
  const errors=[]
  p.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url().slice(0,150))})
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  const wait=async title=>p.waitForFunction(t=>window.playground?.scene?.replayMeta?.().game?.title===t,titles(title),{timeout:45000})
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

    return s
  }
  async function shot(name,position,look) {
    if(!process.argv.includes('--shots'))return
    mkdirSync(path,{recursive:true})
    const hide=await p.addStyleTag({content:'#viewport {position:fixed!important; inset:0!important; width:100vw!important;height:100vh!important;z-index:9999} #viewport > :not(canvas):not(.game-panel):not(.forma-guide):not(.mission-brief):not(.kit-panel):not(.game-damage):not(.game-flash){display:none!important}'})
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
  await p.click('#preferences')
  await p.getByLabel('3D-Ton').check()
  await p.locator('dialog').getByText('aktiv',{exact:true}).waitFor()
  await p.locator('dialog.preferences').getByText('Schließen',{exact:true}).click()
  p.on('console',m=>{if(m.type()==='error')console.log(m.location().url,m.text().slice(0,240))})
  async function generate(prompt,title){
    await p.selectOption('#mission-mode','prompt')
    await p.fill('#forma-prompt',prompt)
    await p.click('#forma-create')
    try{await wait(title)}catch(e){console.log(await p.locator('#forma-report').innerText());throw e}
    await p.evaluate(()=>window.playground.measure(8))
    const result=await p.innerText('#forma-report')
    console.log(title,result)
    assert.match(result,/Restleben/)
  }
  const kit=()=>p.evaluate(()=>{
    const s=new Uint32Array(16)
    if(!window.playground.scene.engine.raw.kit_state(s))throw Error('Missing kit state')
    return [...s]
  })
  await generate('Verteidige den Startpunkt in Marea gegen drei Wellen.','Marea · Verteidigung')
  assert.equal(await p.evaluate(()=>window.playground.viewport.cameraMode),'third-person.shoulder')
  await step(71)
  await p.evaluate(()=>window.playground.measure(3))
  await step(1,'f','b')
  assert.equal((await kit())[3],5)
  await p.evaluate(()=>window.playground.measure(3))
  assert.equal(await p.textContent('.game-damage'),'−75')
  await step(5)
  await shot('Defense',[-27,2.4,-3],[-13,1.5,1.5])
  await step(1,'t')
  assert.ok((await kit())[5])
  await step(60)
  assert.equal((await kit())[3],6)
  await step(1,'x')
  assert.equal((await kit())[2],1)
  await step(1,'q')
  assert.ok((await kit())[1])
  await generate('Schleichspiel in Marea. Sammle unentdeckt drei Dokumente.','Marea · Schleichen')
  await step(239,'w','c')
  await p.evaluate(()=>window.playground.measure(2))
  await step(21,'w','c')
  assert.equal(await p.getAttribute('.game-panel','data-look'),'dusk')
  await shot('Stealth',[-20,2.4,3],[-8,1,0])
  assert.equal((await step(1,'f'))[0],2)
  await generate('Zeitrennen im Schnee mit vier Toren, Ausdauer und Doppelsprung in 35 Sekunden.','Frostpine Pass · Zeitrennen')
  await step(55,'w','Shift')
  await p.evaluate(()=>window.playground.measure(3))
  assert.ok(await p.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches||window.playground.viewport.rig.fov.boost>0))
  await step(13,'w','Space')
  await step(1,'w')
  await step(12,'w','Space')
  assert.equal((await kit())[13],1)
  await shot('Jump',[-23,3.5,-2],[-10,2.3,0])
  await generate('Überlebe 30 Sekunden bei Regen in Marea.','Marea · Überleben')
  await p.evaluate(()=>window.playground.setRunning(true))
  await p.waitForFunction(()=>window.playground.scene.engine.raw.tick>60)
  await p.evaluate(()=>window.playground.setRunning(false))
  assert.equal(await p.getAttribute('.game-panel','data-look'),'storm')
  await shot('Rain',[-27,2.3,2],[-13,1.2,0])
  await generate('Survival bei Sonnenuntergang in der Wüste für 30 Sekunden.','Copper Bend · Überleben')
  await step(180,'f')
  assert.equal(await p.getAttribute('.game-panel','data-look'),'sunset')
  await shot('Survival',[-42,2.4,-2],[-25,1.3,0])
  const download=p.waitForEvent('download')
  await p.getByText('Paket speichern',{exact:true}).click()
  const file=await download
  await p.selectOption('#game-list','vault')
  await wait('vault')
  await p.locator('#forma-bundle').setInputFiles(await file.path())
  await wait('Copper Bend · Überleben')
  const alternate=p.waitForEvent('download')
  await p.getByText('Lauf speichern',{exact:true}).click()
  const replay=await alternate
  await p.locator('#replay-controls input[type=file]').setInputFiles(await replay.path())
  await p.waitForFunction(()=>window.playground.scene?.engine.raw.playback_status()[0],null,{timeout:15000})
  const outcome=await p.evaluate(()=>{
    const a=window.playground
    a.setRunning(false)
    const raw=a.scene.engine.raw,s=new Uint32Array(9)
    raw.run_playback_to_end()
    raw.game_state(s)
    return [s[0],raw.playback_divergence()]
  })
  assert.deepEqual(outcome,[1,''])
  assert.deepEqual(errors,[])
} finally {await browser.close()}
