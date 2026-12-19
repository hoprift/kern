import assert from 'node:assert/strict';
import {chromium} from '../../shooter/node_modules/playwright/index.mjs';
import {loadNodeRuntime} from './node-runtime.ts';
import {recordDriveScript} from '../packages/engine-runtime/src/replay.ts';

const runtime=await loadNodeRuntime();
const browser=await chromium.launch({
  executablePath:process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--enable-gpu','--use-angle=d3d11'],
});
try {
  const page=await browser.newPage({viewport:{width:1600,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:5173/?scene=racing');
  await page.waitForFunction(()=>window.playground?.scene);
  const state=()=>page.evaluate(()=>window.playground.scene.engine.raw.state_hash());
  const before=await state();
  await page.getByRole('button',{name:'A/B',exact:true}).click();
  const dialog=page.locator('.replay-comparison');
  const run=()=>dialog.getByText('Vergleichen',{exact:true}).click();
  await run();
  await dialog.getByText('Tick 61',{exact:true}).waitFor();
  assert.match(await dialog.innerText(),/Quaternion/);
  const selectors=dialog.locator('select');
  await selectors.last().selectOption('accelerate');
  await run();
  await dialog.getByText('Gleicher Verlauf',{exact:false}).waitFor();
  assert.equal(await dialog.locator('table').count(),0);
  for(const [i,id] of ['accelerate','handbrake_drift'].entries()) {
    await selectors.nth(i).selectOption('file');
    await dialog.locator('input').nth(i).setInputFiles({
      name:id+'.rply',mimeType:'application/octet-stream',
      buffer:Buffer.from(recordDriveScript(runtime,id,'racing')),
    });
  }
  await run();
  await dialog.getByText('Tick 181',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await state(),before);
  assert.deepEqual(errors,[]);
  console.log('Replay comparison, matching inputs, two files and scene isolation OK');
} finally { await browser.close(); }
