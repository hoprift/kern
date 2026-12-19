import {chromium} from '../../shooter/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {examples} from '../packages/engine-runtime/src/game-examples.ts'

const path='.engine/phase114'
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-gpu','--use-angle=d3d11']})
try {
  const p=await browser.newPage({viewport:{width:1600,height:900}})
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  const wait=async title=>p.waitForFunction(t=>window.playground?.scene?.replayMeta?.().game?.title===t,titles(title),{timeout:12000})
  const titles=id=>examples[id]?.title??id
  async function select(id) {
    await p.selectOption('#game-list',id)
    await wait(id)
    await p.evaluate(()=>document.activeElement.blur())
  }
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
  await shot('Kristalle',[3.4,3.8,4],[0,1,-5])
  await select('sprint')
  await select('vault')
  await p.evaluate(()=>window.playground.measure(8))
  assert.equal((await step(235,'w'))[7],8)
  await shot('Schalter',[0,2.4,-9],[0,1.3,-16])
  await p.evaluate(()=>window.playground.measure(8))
  assert.equal((await step(1,'e'))[4],0)
  assert.equal((await step(120,'w'))[0],1)
  await p.keyboard.press('r')
  assert.equal((await step(1))[5],0)
  await select('sprint')
  await step(55,'w')
  await shot('Sprint',[4.3,1.9,-2],[0,1,6])
  assert.equal((await step(180,'w'))[0],1)
  await select('parkour')
  await p.evaluate(()=>window.playground.measure(8))
  await step(65,'w')
  await step(20,'w','Space')
  await shot('Glutpfad',[-4,2.6,-2],[0,1,-7])
  const file=async game=>p.setInputFiles('#game-file',{name:'game.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(game))})
  await file({version:2})
  await p.getByText(/Nur Version 1/).waitFor()
  await file({...examples.sprint,title:'Import'})
  await wait('Import')
  assert.equal((await step(240,'w'))[0],1)
  await file({...examples.sprint,title:'Momiji',world:'sh-momiji@4',objective:'Erreiche das Tor auf der anderen Seite.',
    objects:[{id:'ziel',kind:'finish',marker:'spawn-b',half:[3,3,1],trigger:{on:'enter',end:'win'}}]})
  await wait('Momiji')
  await shot('Momiji',[6,5,24],[0,1.4,8])
  await select('vault')
  assert.deepEqual(errors,[])
} finally {await browser.close()}
