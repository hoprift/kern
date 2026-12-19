import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase178'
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
  await generate('Befreie drei Gefangene aus einem bewachten Hafen. Sie sollen mir folgen, bei Gefahr Schutz suchen und gemeinsam mit mir den Evakuierungspunkt erreichen.','Marea · Eskorte')
  const download=p.waitForEvent('download')
  await p.getByText('Lauf speichern',{exact:true}).click()
  const file=await (await download).path()
  const {readFileSync}=await import('node:fs')
  assert.equal(await p.evaluate(bytes=>window.playground.scene.engine.raw.start_playback(Uint8Array.from(bytes)),[...readFileSync(file)]),'')
  async function advance(tick){
    const state=await p.evaluate(tick=>{
      const s=window.playground.scene,r=s.engine.raw
      const npcs=new Float32Array(30),game=new Uint32Array(9)
      while(r.tick<tick&&!game[0]){
        r.step()
        r.game_state(game)
      }
      if(!r.npc_state(npcs))throw Error('Missing NPC packet')
      return {actor:[...r.entity_info(s.cameraEntity())].slice(0,3),
        modes:[npcs[6],npcs[14],npcs[22]],result:game[0],tick:r.tick}
    },tick)
    console.log(state)
    await p.evaluate(()=>window.playground.measure(8))
    return state
  }
  await advance(73)
  await shot('Harbor',[-21,2.4,-2],[-10,1,0])
  const first=await advance(160)
  assert.ok(first.modes[0]!==0)
  await shot('Guards',[-16,2.5,2],[-6,1,0])
  const team=await advance(835)
  assert.ok(team.modes.every(m=>m===1))
  const [x,y,z]=team.actor
  await shot('Escort',[x-5,y+2.4,z+.6],[x+1.6,y+1,z])
  await shot('Coast',[x+4.4,y+3,z-4.8],[x+.6,y+.85,z])
  const end=await advance(4000)
  assert.equal(end.result,1)
  assert.deepEqual(end.modes,[4,4,4])
  await shot('Won',[-25,3,4],[-14,1,3])
  assert.deepEqual(errors,[])
} finally {await browser.close()}
