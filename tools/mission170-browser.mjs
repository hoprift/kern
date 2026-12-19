import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase170'
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-gpu','--use-angle=d3d11']})
try {
  const p=await browser.newPage({viewport:{width:1600,height:900}})
  const errors=[]
  p.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url().slice(0,150))})
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  const wait=async title=>p.waitForFunction(t=>window.playground?.scene?.replayMeta?.().game?.title===t,titles(title),{timeout:45000})
  const titles=id=>examples[id]?.title??id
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
  await generate('Sammle zwei Schlüssel in Marea am Mittag, befreie einen Gefangenen und verteidige ihn 30 Sekunden.','Marea · Rettung')
  const download=p.waitForEvent('download')
  await p.getByText('Lauf speichern',{exact:true}).click()
  const file=await (await download).path()
  const {readFileSync}=await import('node:fs')
  assert.equal(await p.evaluate(bytes=>window.playground.scene.engine.raw.start_playback(Uint8Array.from(bytes)),[...readFileSync(file)]),'')
  async function advance(stage,ticks){
    const state=await p.evaluate(({stage,ticks})=>{
      const s=window.playground.scene,r=s.engine.raw
      const story=new Uint32Array(23),game=new Uint32Array(9)
      for(let i=0;i<12000;i++){
        r.story_state(story)
        r.game_state(game)
        if(game[0]||story[0]===stage&&story[1]>=ticks)break
        r.step()
      }
      return {actor:[...r.entity_info(s.cameraEntity())].slice(0,3),phase:story[0],shield:story[2],result:game[0],tick:r.tick}
    },{stage,ticks})
    console.log(state)
    assert.equal(state.phase,stage)
    await p.evaluate(()=>window.playground.measure(6))
    return state
  }
  await advance(0,60)
  await shot('Keys',[-22,2.3,-1.7],[-10,1.4,1])
  const rescue=await advance(1,142)
  const [a,b,c]=rescue.actor
  await shot('Rescue',[a-4,b+2,c-2],[a+5,b+1,c])
  const defense=await advance(2,120)
  assert.ok(defense.shield>0)
  const [x,y,z]=defense.actor
  await shot('Defense',[x+4,y+2.6,z+3.1],[x-3,y+1,z])
  const end=await advance(2,1800)
  assert.equal(end.result,1)
  await shot('Won',[x-5,y+2.5,z+3],[x,y+1,z])
  assert.deepEqual(errors,[])
} finally {await browser.close()}
