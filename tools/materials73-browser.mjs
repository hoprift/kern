import assert from 'node:assert/strict';
import { chromium } from '../../shooter/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/?scene=racing');
  const ready = () => page.waitForFunction(() => window.playground?.scene != null);
  await ready();
  for (const id of ['asphalt', 'ice', 'sand', 'grass', 'wood', 'metal', 'wet_asphalt']) {
    await page.selectOption('#track-material', id);
    await ready();
    await page.waitForFunction(id => {
      const field = document.querySelector('#track-material');
      return field?.value === id && document.querySelector('#hud').textContent.includes(field.selectedOptions[0].text);
    }, id);
  }
  async function replay() {
    const buttons = page.locator('#replay-controls button');
    await buttons.nth(0).click();
    await page.waitForFunction(() => window.playground.scene?.engine.raw.is_recording);
    const expected = await page.evaluate(() => {
      const pg = window.playground;
      pg.setRunning(false);
      const raw = pg.scene.engine.raw;
      raw.set_input(0.1, 1, 0);
      for (let i = 0; i < 90; i++) raw.step();
      return raw.state_hash();
    });
    await buttons.nth(1).click();
    if (await page.locator('#track-material').count()) await page.selectOption('#track-material', 'ice');
    await ready();
    await buttons.nth(2).click();
    await page.waitForFunction(() => window.playground.scene?.engine.raw.playback_status()[0]);
    const actual = await page.evaluate(() => {
      const raw = window.playground.scene.engine.raw;
      raw.run_playback_to_end();
      return [raw.state_hash(), raw.playback_divergence()];
    });
    assert.deepEqual(actual, [expected, '']);
    await buttons.nth(1).click();
  }
  await replay();
  assert.equal(await page.inputValue('#track-material'), 'wet_asphalt');
  for (const id of ['forma', 'explore']) {
    await page.selectOption('#scene-select', id);
    await ready();
    if (id === 'forma') {
      await replay();
      await page.selectOption('#forma-map', 'kern-valley');
      await ready();
    }
    assert.equal(await page.evaluate(() => window.playground.scene.replayMeta().setup), 5);
    await replay();
    console.log(id, 'replay OK');
  }
  await page.selectOption('#scene-select', 'sandbox');
  await ready();
  await page.selectOption('#scene-settings select', 'materials');
  await ready();
  assert.equal(await page.evaluate(() => window.playground.scene.engine.raw.entity_count), 4);
  assert.deepEqual(errors, []);
  console.log('Seven surfaces, wet asphalt replay and sandbox OK');
} finally {
  await browser.close();
}
