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
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:5173/?scene=racing');
  await page.waitForFunction(() => window.playground?.scene != null);
  const buttons = page.locator('#replay-controls button');
  await buttons.nth(0).click();
  await page.waitForFunction(() => window.playground.scene?.engine.raw.is_recording);
  const expected = await page.evaluate(() => {
    const pg = window.playground;
    pg.setRunning(false);
    const raw = pg.scene.engine.raw;
    raw.set_input(0.1, 1, 0);
    while (raw.tick < 150) raw.step();
    const hash = raw.state_hash();
    while (raw.tick < 360) raw.step();
    return hash;
  });
  await buttons.nth(1).click();
  await buttons.nth(2).click();
  await page.waitForFunction(() => window.playground.scene?.engine.raw.playback_status()[0]);
  await page.evaluate(() => {
    window.playground.setRunning(false);
    window.playground.scene.engine.raw.run_playback_to_end();
  });
  await page.waitForSelector('#tick-go');
  await page.waitForSelector('#entity-list option:nth-child(2)', { state: 'attached' });
  await page.selectOption('#entity-list', { index: 1 });
  await page.click('#pin-entity');
  await page.check('#debug-toggle');
  const at = tick => page.waitForFunction(t => window.playground.scene?.engine.raw.tick === t, tick);
  await page.fill('#tick-number', '150');
  await page.click('#tick-go');
  await at(150);
  assert.equal(await page.evaluate(() => window.playground.scene.engine.raw.state_hash()), expected);
  await page.waitForFunction(() => document.querySelector('#entity-delta').textContent.includes('360 → 150'));
  await page.click('#tick-next');
  await at(151);
  await page.click('#tick-back');
  await at(150);
  await page.click('#profiler summary');
  await page.waitForSelector('#profile-save:enabled');
  await page.click('#profile-pause');
  await page.click('#tick-next');
  await at(151);
  await page.locator('#profile-chart').evaluate(el => {
    const rect = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('click', { clientX: rect.right - 0.1 }));
  });
  await at(150);
  await page.locator('#tick-range').evaluate(el => {
    el.value = '0';
    el.dispatchEvent(new Event('change'));
  });
  await at(0);
  for (const id of ['foundation', 'sandbox', 'stress', 'character', 'animation', 'forma', 'explore']) {
    await page.selectOption('#scene-select', id);
    await page.waitForFunction(() => window.playground.scene != null);
    await page.waitForFunction(() => document.querySelector('#entity-count').textContent.includes('Treffer'));
    assert.equal(await page.textContent('#entity-delta'), '');
    if (await page.locator('#entity-list option').count() > 1) {
      await page.selectOption('#entity-list', { index: 1 });
      await page.waitForSelector('#pin-entity:enabled');
      await page.fill('#entity-search', '99999999999');
      await page.waitForFunction(() => document.querySelector('#entity-count').textContent.startsWith('0 Treffer'));
      await page.fill('#entity-search', '');
    }
    console.log(id, 'OK');
  }
  assert.deepEqual(errors, []);
  console.log('Replay OK', expected, '360 → 150 → 151 → 150, profile jump and tick 0');
} finally {
  await browser.close();
}
