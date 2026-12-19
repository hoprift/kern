import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase154'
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
  async function preview(command){
    await p.fill('#mission-edit',command,{timeout:6000})
    await p.click('#mission-preview-edit')
    await p.waitForFunction(()=>!document.querySelector('.mission-history').inert)
    const diff=await p.innerText('#mission-diff')
    console.log(diff)
    assert.ok(await p.isEnabled('#mission-apply'),diff)
    return diff
  }
  const waves=n=>p.waitForFunction(n=>window.playground?.scene?.replayMeta?.().game?.kit?.waves===n,n,{timeout:12000})
  const world=()=>p.evaluate(()=>window.playground.scene.replayMeta().game.world)
  await generate('Verteidige den Startpunkt in Marea gegen drei Wellen.','Marea · Verteidigung')
  const original=await world()
  await step(68)
  await shot('Before',[-27,2.4,-3],[-13,1.5,1.5])
  const diff=await preview('Mach die Gegner aggressiver, füge zwei weitere Wellen hinzu und lass die Mission nachts stattfinden. Behalte meine bisherige Welt.')
  assert.match(diff,/Wellen · 3 → 5/)
  await waves(3)
  if(process.argv.includes('--shots')){
    await p.locator('#mission-diff').evaluate(e=>e.scrollIntoView({block:'center'}))
    await p.screenshot({path:path+'/Preview.png'})
  }
  await p.click('#mission-apply')
  await waves(5)
  assert.equal(await world(),original)
  await step(68)
  await shot('Night',[-27,2.4,-3],[-13,1.5,1.5])
  await p.click('#mission-undo')
  await waves(3)
  await p.click('#mission-redo')
  await waves(5)
  await p.reload()
  await p.click('#mission-reopen')
  await waves(5)
  await p.click('#mission-undo')
  await waves(3)
  await preview('Mach es Abend')
  await p.click('#mission-apply')
  await p.locator('#mission-revision').filter({hasText:'V3'}).waitFor()
  assert.match(await p.innerText('#mission-versions'),/V3 von V1/)
  await p.selectOption('#mission-versions','1')
  await p.click('#mission-restore')
  await waves(5)
  await generate('Sammle zwei Pakete in einer Welt mit Straße','Meadow · Bergung')
  const meadow=await world()
  await preview('Füge einen See, einen Hügel und eine Bank hinzu und mach es Abend')
  await p.click('#mission-apply')
  await p.waitForFunction(w=>{const g=window.playground?.scene?.replayMeta?.().game;return !!g&&g.world!==w},meadow)
  await step(60,'w')
  await shot('Meadow',[8,14,24],[0,0,0])
  assert.deepEqual(errors,[])
  console.log('OK')
} finally {await browser.close()}
