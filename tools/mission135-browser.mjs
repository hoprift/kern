import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase135'
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-gpu','--use-angle=d3d11']})
try {
  const p=await browser.newPage({viewport:{width:1600,height:900}})
  const errors=[]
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
    const hide=await p.addStyleTag({content:'#viewport {position:fixed!important; inset:0!important; width:100vw!important;height:100vh!important;z-index:9999} #viewport > :not(canvas):not(.game-panel):not(.forma-guide):not(.mission-brief){display:none!important}'})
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
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,240))})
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
  await generate('Sammle drei gestohlene Gegenstände in einer mediterranen Küstenstadt, weiche zwei Wachen aus und entkomme zum Hafen.','Marea · Flucht')
  await shot('Marea',[-29,3.8,-3],[-13,1.3,1])
  await generate('Frostpine Pass, schwer. Besiege drei Wachen in 1 Sekunde.','Frostpine Pass · Angriff')
  assert.match(await p.innerText('#forma-report'),/Zeitlimit zu kurz/)
  await step(68,'w')
  await shot('Frostpine',[-26,2.5,-2],[-13,1.3,0])
  await generate('Sammle zwei Artefakte oder besiege zwei Wachen in der Wüste.','Copper Bend · Infiltration')
  await step(155,'w')
  await shot('Copper',[-34,3,2],[-16,1.4,0])
  await generate('Leichter Ziellauf mit vier Toren in einer Welt mit See und Straße.','Meadow · Ziellauf')
  assert.equal((await step(880,'w'))[0],1)
  assert.match(await p.innerText('.mission-brief'),/Mission geschafft/)
  await shot('Meadow',[30,6,9],[17,0,-1])
  const download=p.waitForEvent('download')
  await p.getByText('Paket speichern',{exact:true}).click()
  const file=await download
  await p.selectOption('#game-list','vault')
  await wait('vault')
  await p.locator('#forma-bundle').setInputFiles(await file.path())
  await wait('Meadow · Ziellauf')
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
