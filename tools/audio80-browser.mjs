import assert from 'node:assert/strict';
import { chromium } from '../../shooter/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: process.env.KERN_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--enable-gpu','--use-angle=d3d11'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(12000);
  await page.goto('http://127.0.0.1:5173/?scene=racing');
  const ready = () => page.waitForFunction(() => window.playground?.scene != null);
  await ready();
  await page.selectOption('#wheel-course','split');
  await ready();
  await page.click('#preferences');
  await page.getByLabel('3D-Ton').check();
  await page.getByLabel('Partikel').uncheck();
  await page.getByLabel('Reifenspuren').uncheck();
  await page.keyboard.press('Escape');
  await page.keyboard.down('w');
  await page.evaluate(() => window.playground.setRunning(true));
  await page.waitForFunction(() => window.playground.scene.ctx.atmosphere.sound?.road?.mix.grass > .05);
  await page.evaluate(() => {
    const pg = window.playground;
    const player = pg.scene.ctx.atmosphere.sound;
    const road = player.road;
    const analyser = player.ctx.createAnalyser();
    analyser.fftSize = 1024;
    for (const layer of road.layers) layer.volume.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    window.testAudio = { player, road, peak() {
      analyser.getFloatTimeDomainData(samples);
      return samples.reduce((max,x)=>Math.max(max,Math.abs(x)),0);
    }};
  });
  await page.waitForFunction(() => window.testAudio.peak()>.001 && window.testAudio.road.mix.asphalt>0);
  await page.keyboard.down('d');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.testAudio.road.mix.squeal>.01);
  await page.evaluate(() => window.playground.setRunning(false));
  for (const key of ['w','d','Space']) await page.keyboard.up(key);
  await page.waitForFunction(() => window.testAudio.peak()<.00001);
  console.log('Mixed surfaces, measured output, drift and pause OK');
  await page.selectOption('#wheel-course','ramp');
  await ready();
  await page.click('#preferences');
  await page.getByLabel('Klangprofil').selectOption('quiet');
  await page.getByLabel('Wetter').selectOption('rain');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = window.testAudio;
    const tick = () => {
      if (a.road.mix.water>0) a.wet = true;
      if (a.road.mix.flight>.06 && !a.road.mix.water && !a.road.mix.asphalt) a.flight = true;
      if (a.flight && a.road.mix.thump>0) a.landed = true;
      if (!a.landed) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.keyboard.down('w');
  await page.evaluate(() => window.playground.setRunning(true));
  await page.waitForFunction(() => window.testAudio.landed && window.testAudio.wet);
  await page.keyboard.up('w');
  await page.evaluate(() => window.playground.setRunning(false));
  assert.ok(await page.evaluate(() => {
    const {player,road} = window.testAudio;
    return player.road === road && road.layers.length === 6 && player.roadGain === .4;
  }));
  console.log('Rain, flight, landing and node reuse OK');
  await page.click('#preferences');
  const volume = page.locator('label').filter({hasText:'Reifen und Fahrwerk'}).locator('input');
  await volume.press('Home');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.playground.setRunning(true));
  await page.waitForFunction(() => window.testAudio.player.roadGain===0 && window.testAudio.peak()<.00001);
  await page.click('#preferences');
  await page.getByLabel('3D-Ton').uncheck();
  await page.waitForFunction(() => window.testAudio.player.ctx.state==='closed');
  assert.deepEqual(errors,[]);
  console.log('Mute and disposal OK');
} finally {
  await browser.close();
}
