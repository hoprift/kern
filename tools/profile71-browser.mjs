import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '../../shooter/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/?run');
  await page.waitForFunction(() => window.playground?.scene != null);
  await page.click('#profiler summary');
  await page.waitForFunction(() => Number.parseInt(document.querySelector('#profile-count').textContent.split(' ')[2]) >= 5);
  await page.click('#profile-pause');
  async function snapshot() {
    const download = page.waitForEvent('download');
    await page.click('#profile-save');
    return JSON.parse(await readFile(await (await download).path(), 'utf8'));
  }
  const first = await snapshot();
  assert.ok(first.rows.length >= 5 && first.rows.length <= 240);
  assert.equal(first.frame.n, first.rows.length);
  assert.ok(first.rows.every(r => r.wasmBytes > 0 && r.calls > 0 && r.frameMs > 0));
  assert.deepEqual((await snapshot()).rows, first.rows);
  await page.click('#profile-clear');
  assert.ok(await page.isDisabled('#profile-save'));
  await page.click('#profile-pause');
  await page.waitForSelector('#profile-save:enabled');
  await page.click('#profile-pause');
  await page.click('#btn-reset');
  assert.ok(await page.isDisabled('#profile-save'));
  assert.deepEqual(errors, []);
  console.log('Profiler OK', first.scene, first.frame.n, 'frames, GPU samples', first.gpu.n);
} finally {
  await browser.close();
}
