import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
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
  await page.waitForFunction(() => window.playground?.scene != null);
  await page.click('#preferences');
  await page.getByLabel('3D-Ton').check();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const pg = window.playground, player = pg.scene.ctx.atmosphere.sound;
    const ctx = player.ctx;
    // Capture only the app's post-limiter output, never the microphone.
    const tap = ctx.createScriptProcessor(1024,1,1);
    const samples = [];
    tap.onaudioprocess = e => {
      if (samples.length < ctx.sampleRate*12) samples.push(...e.inputBuffer.getChannelData(0));
    };
    player.limiter.connect(tap);
    tap.connect(ctx.destination);
    window.testMotor = { player, tap, samples };
    pg.setRunning(true);
  });
  await page.waitForFunction(() => window.testMotor.player.motor?.active && window.testMotor.samples.length>40000);
  await page.keyboard.down('w');
  await page.waitForFunction(() => window.testMotor.player.motor.state.gear >= 3);
  await page.keyboard.up('w');
  await page.waitForFunction(() => window.testMotor.player.motor.state.load < .15);
  const hold = async seconds => {
    const until = await page.evaluate(s => window.testMotor.player.ctx.currentTime+s,seconds);
    await page.waitForFunction(t => window.testMotor.player.ctx.currentTime>=t,until);
  };
  await hold(.65);
  await page.keyboard.down('s');
  await page.waitForFunction(() => window.testMotor.player.motor.state.reverse>.9);
  await hold(.85);
  await page.keyboard.up('s');
  await page.evaluate(() => window.playground.setRunning(false));
  await hold(.2);
  const result = await page.evaluate(() => {
    const {samples,player,tap} = window.testMotor;
    tap.disconnect();
    player.limiter.disconnect(tap);
    return {rate:player.ctx.sampleRate,peak:samples.reduce((m,x)=>Math.max(m,Math.abs(x)),0),
      pcm:samples.map(x=>Math.round(x*32767)), layers:player.motor.layers.length};
  });
  assert.equal(result.layers,3);
  assert.ok(result.peak>.001 && result.peak<1);
  const wav = Buffer.alloc(44+result.pcm.length*2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length-8,4);
  wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);
  wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(result.rate,24);
  wav.writeUInt32LE(result.rate*2,28);
  wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);
  wav.write('data',36);
  wav.writeUInt32LE(wav.length-44,40);
  result.pcm.forEach((v,i)=>wav.writeInt16LE(v,44+i*2));
  mkdirSync('.engine',{recursive:true});
  writeFileSync('.engine/motor81.wav',wav);
  console.log('Idle, upshift, coast, reverse and combined signal OK',result.peak,result.rate);
  await page.click('#preferences');
  await page.locator('label').filter({hasText:'Motor'}).locator('input').press('Home');
  await page.keyboard.press('Escape');
  await page.keyboard.down('s');
  await page.evaluate(() => window.playground.setRunning(true));
  await page.waitForFunction(() => {
    const {motor,road} = window.testMotor.player;
    return !motor.active && motor.layers.every(l=>l.volume.gain.value<.00001) && road.mix.asphalt>.1;
  });
  await page.keyboard.up('s');
  await page.click('#preferences');
  await page.getByLabel('3D-Ton').uncheck();
  await page.waitForFunction(() => window.testMotor.player.ctx.state==='closed');
  assert.deepEqual(errors,[]);
  console.log('Independent motor mute and disposal OK');
  await page.addInitScript(() => {
    window.tones = [];
    const setWave = OscillatorNode.prototype.setPeriodicWave;
    OscillatorNode.prototype.setPeriodicWave = function(wave) {
      window.tones.push(this);
      return setWave.call(this,wave);
    };
  });
  await page.goto('http://127.0.0.1:5173/sprint.html');
  await page.click('.feedback summary');
  await page.locator('.feedback input[type=range]').press('End');
  await page.keyboard.down('w');
  await page.waitForFunction(() => window.tones.length===3 && window.tones[0].frequency.value>45 &&
    window.tones[0].frequency.value<110);
  await page.keyboard.up('w');
  await page.click('#pause');
  assert.deepEqual(errors,[]);
  console.log('Sprint motor OK');
} finally {
  await browser.close();
}
