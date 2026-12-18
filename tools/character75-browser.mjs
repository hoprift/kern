import assert from 'node:assert/strict';
import { chromium } from '../../shooter/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:5173/?scene=character');
  const ready = () => page.waitForFunction(() => window.playground?.scene != null);
  await ready();
  await page.check('#debug-toggle');
  await page.click('#btn-step');
  await page.evaluate(() => { for(let i=0;i<15;i++) window.playground.step(); });
  const status = page.locator('#character-debug');
  await page.waitForFunction(() => document.querySelector('#character-debug')?.textContent.includes('2/2'));
  await page.keyboard.down('Space');
  await page.keyboard.press('n');
  await page.keyboard.up('Space');
  await page.waitForFunction(() => document.querySelector('#character-debug').textContent.includes('Absprung'));
  assert.match(await status.textContent(), /Luft.*0\/2/s);
  for (const id of ['stairs', 'slope']) {
    await page.selectOption('#course-start', id);
    await ready();
    await page.evaluate(() => {
      const raw = window.playground.scene.engine.raw;
      raw.set_input(0,1,16);
      for (let i=0; i<raw.tick_rate; i++) raw.step();
    });
    await page.waitForFunction(() => document.querySelector('#character-debug').textContent.includes('Gehen'));
    const snapshot = () => page.evaluate(() => {
      const scene = window.playground.scene;
      return ['foot_L','foot_R'].map(key => {
        const node = scene.model.bone(key);
        return node.getWorldPosition(node.position.clone()).toArray();
      });
    });
    const first = await snapshot();
    assert.ok(first.flat().every(Number.isFinite));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await snapshot(), first);
    console.log(id, await status.textContent());
  }
  await page.selectOption('#course-start','shuttle');
  await ready();
  const buttons = page.locator('#replay-controls button');
  await buttons.nth(0).click();
  await page.waitForFunction(() => window.playground.scene?.engine.raw.is_recording);
  const mid = await page.evaluate(() => {
    const pg = window.playground;
    pg.setRunning(false);
    const raw = pg.scene.engine.raw;
    raw.set_input(0,0,16);
    for(let i=0;i<60;i++) raw.step();
    const result = { tick:raw.tick, hash:raw.state_hash(), z:raw.shuttle_z() };
    for(let i=0;i<90;i++) raw.step();
    return result;
  });
  await buttons.nth(1).click();
  await page.selectOption('#course-start', 'standard');
  await ready();
  await buttons.nth(2).click();
  await page.waitForFunction(() => window.playground.scene?.engine.raw.playback_status()[0]);
  await page.evaluate(() => {
    window.playground.setRunning(false);
    window.playground.scene.engine.raw.run_playback_to_end();
  });
  await page.fill('#tick-number', String(mid.tick));
  await page.click('#tick-go');
  await page.waitForFunction(t => window.playground.scene?.engine.raw.tick === t, mid.tick);
  await page.waitForFunction(z => window.playground.scene?.platform?.position.z === z, mid.z);
  assert.equal(await page.inputValue('#course-start'), 'shuttle');
  assert.equal(await page.evaluate(() => window.playground.scene.engine.raw.state_hash()), mid.hash);
  assert.deepEqual(errors, []);
  console.log('Jump, paused IK and shuttle replay OK');
} finally {
  await browser.close();
}
