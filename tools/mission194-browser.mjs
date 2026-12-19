import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase194'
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
  await generate('Mit Crafting und Handel sammle Vorräte, rette Überlebende und verteidige das Lager nachts auf einer schwierigen Insel','Nachtwache')
  assert.match(await p.innerText('#forma-report'),/Sprint/)
  assert.match(await p.innerText('#forma-report'),/Vergleich/)
  const download=p.waitForEvent('download')
  await p.getByText('Lauf speichern',{exact:true}).click()
  const file=await (await download).path()
  const {readFileSync}=await import('node:fs')
  assert.equal(await p.evaluate(bytes=>window.playground.scene.engine.raw.start_playback(Uint8Array.from(bytes)),[...readFileSync(file)]),'')
  async function advance(tick){
    const state=await p.evaluate(tick=>{
      const s=window.playground.scene,r=s.engine.raw
      const npcs=new Float32Array(14),game=new Uint32Array(9)
      while(r.tick<tick&&!game[0]){
        r.step()
        r.game_state(game)
      }
      if(!r.npc_state(npcs))throw Error('Missing NPC packet')
      return {actor:[...r.entity_info(s.cameraEntity())].slice(0,3),
        mode:npcs[6],result:game[0],tick:r.tick}
    },tick)
    console.log(state)
    await p.evaluate(()=>window.playground.measure(8))
    return state
  }
  await advance(175)
  assert.match(await p.innerText('.inventory-panel'),/Waffe 1/)
  await shot('Harbor',[-21,2.4,-2],[-10,1,0])
  const team=await advance(435)
  const [x,y,z]=team.actor
  await shot('Rescue',[x-5,y+2.4,z+.6],[x+1.6,y+1,z])
  const camp=await advance(985)
  assert.equal(camp.mode,4)
  assert.equal(await p.evaluate(()=>window.playground.scene.replayMeta().game.story.stages.at(-1).night),true)
  await p.waitForFunction(()=>window.playground.viewport.scene.background.b<.25,undefined,{timeout:8000})
  await p.waitForTimeout(800)
  const [a,b,c]=camp.actor
  await shot('Camp',[a-4,b+2.6,c-1.6],[a+3,b+1,c])
  const end=await advance(4000)
  assert.equal(end.result,1)
  await p.evaluate(()=>{
    const {scene}=window.playground
    scene.reset()
    const raw=scene.engine.raw,flow=new Uint32Array(23)
    for(let i=0;i<200;i++){
      raw.set_input(1,0,16|(i%2?0:1<<14))
      raw.step()
      raw.story_state(flow)
      if(flow[0]===1)return
    }
    throw Error('Missing loot')
  })
  await p.waitForTimeout(300)
  await p.keyboard.down('Digit4')
  assert.equal(await p.evaluate(()=>{
    window.playground.step()
    const flow=new Uint32Array(23)
    window.playground.scene.engine.raw.story_state(flow)
    return flow[18]
  }),1)
  await p.keyboard.up('Digit4')
  assert.deepEqual(errors,[])
} finally {await browser.close()}
