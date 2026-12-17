// M15: isolated comparison environment Racing (JS, read-only) vs. engine
// vehicle model (Rust/WASM) with identical input sequences.
//
//   node tools/racing-compare.ts [--quick] [--json]
//
// The racing project is only *imported* (its own `node --test` suite does
// the same); nothing in it is written or changed. Racing modules keep their
// global course state, so this runs in its own process.
//
// The two models are structurally different: racing simulates in track
// coordinates (distance along the centre line + lateral offset, the road
// curvature enters as `demand = curve·v²`), the engine in free world space
// (yaw, steering angle, kinematic bicycle model with grip). Each scenario
// therefore states what is measured on both sides.
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts';
import { ReferenceVehicles } from '../packages/engine-runtime/src/vehicle-reference.ts';
import { defaultParamArray } from '../packages/engine-runtime/src/vehicle-params.ts';
import { summarize } from '../packages/engine-runtime/src/stats.ts';
import { VEHICLE_COLLIDER, VEHICLE_SPAN } from '../packages/engine-runtime/src/collision.ts';
import { loadNodeRuntime, ROOT } from './node-runtime.ts';
import { bindSimulation } from '../packages/engine-runtime/src/integration.ts';

const RACING = resolve(ROOT, '..', 'racing');
const quick = process.argv.includes('--quick');
const asJson = process.argv.includes('--json');
const KMH = 1 / 3.6;
const r = (v: number, d = 2) => (Number.isFinite(v) ? +v.toFixed(d) : null);

if (!existsSync(resolve(RACING, 'driving.js'))) {
  console.log(JSON.stringify({ ok: false, error: `Racing-Projekt nicht gefunden: ${RACING}` }));
  process.exit(1);
}
const imp = (f: string) => import(pathToFileURL(resolve(RACING, f)).href);
const D = await imp('driving.js');
const R = await imp('route.js');
const F = await imp('fleet.js');
const rt = await loadNodeRuntime();

// --- Racing side ----------------------------------------------------------------

type RCar = Record<string, any>;
const RDT = 1 / 120; // racing integrates at 120 Hz substeps (main.js: ceil(dt*120))

/** Distance with the smallest curvature over the next `len` metres. */
function straightStart(len: number): number {
  let best = 0;
  let bestScore = Infinity;
  for (let d = 0; d < R.length - len; d += 5) {
    let s = 0;
    for (let k = 0; k < len; k += 5) s = Math.max(s, Math.abs(R.turn(d + k)));
    if (s < bestScore) [best, bestScore] = [d, s];
  }
  return best;
}

function racingCar(fields: RCar = {}): RCar {
  return { ...D.newDriver('coupe', true), ...fields };
}

const keys = (gas: number, brake: number, steer: number, hand = false) => {
  const k = new Set<string>();
  if (gas) k.add('w');
  if (brake) k.add('s');
  if (steer > 0) k.add('d');
  if (steer < 0) k.add('a');
  if (hand) k.add(' ');
  return Object.assign(k, { gas, brake, axis: steer });
};

// --- Engine side ----------------------------------------------------------------

const EDT = 1 / 60;

function engineCar(walls: [number, number, number, number, number, number, number][] = []) {
  const engine = new EngineBridge(rt, 0, 60);
  const raw = engine.raw;
  for (const w of walls) raw.add_static_box(...w);
  const id = raw.spawn_vehicle(0, 0.5, 0, 0);
  // Same collider setup as the racing scene (track.ts setupRacing).
  raw.set_collider_sphere(id, VEHICLE_COLLIDER.radius, VEHICLE_COLLIDER.restitution, true);
  raw.set_collider_span(id, VEHICLE_SPAN.base, VEHICLE_SPAN.step, VEHICLE_SPAN.height);
  return { engine, raw, id };
}

function tel(raw: EngineBridge['raw'], id: number): Float32Array {
  raw.vehicle_telemetry(id);
  return new Float32Array(rt.memory.buffer, raw.telemetry_ptr(), 9).slice();
}

/** Engine vehicle accelerated to `speed` (m/s) on an open plane, heading +Z. */
function engineAt(speed: number, walls: Parameters<typeof engineCar>[0] = []) {
  const e = engineCar(walls);
  e.raw.set_input(0, 1, 0);
  let guard = 0;
  while (tel(e.raw, e.id)[1] < speed && guard++ < 5000) e.raw.step();
  return e;
}

// --- Scenarios ------------------------------------------------------------------

function acceleration() {
  const start = straightStart(1200);
  const marks = [100, 160, 200].map((k) => k * KMH);
  // Racing: full throttle from standstill on the longest straight.
  const rc = racingCar({ distance: start, furthest: start });
  const rTimes: (number | null)[] = marks.map(() => null);
  let rMax = 0;
  for (let i = 0; i < 40 / RDT; i++) {
    D.driveCar(rc, keys(1, 0, 0), RDT);
    rMax = Math.max(rMax, rc.v);
    marks.forEach((m, k) => {
      if (rTimes[k] === null && rc.v >= m) rTimes[k] = (i + 1) * RDT;
    });
  }
  // Engine: full throttle from standstill.
  const e = engineCar();
  const eTimes: (number | null)[] = marks.map(() => null);
  let eMax = 0;
  e.raw.set_input(0, 1, 0);
  for (let i = 0; i < 40 / EDT; i++) {
    e.raw.step();
    const v = tel(e.raw, e.id)[1];
    eMax = Math.max(eMax, v);
    marks.forEach((m, k) => {
      if (eTimes[k] === null && v >= m) eTimes[k] = (i + 1) * EDT;
    });
  }
  e.engine.dispose();
  return {
    input: 'Vollgas aus dem Stand, 40 s, gerade Strecke (Racing: längste Gerade des Kurses ab d=' + start + ')',
    racing: { t100: r(rTimes[0] ?? NaN), t160: r(rTimes[1] ?? NaN), t200: r(rTimes[2] ?? NaN), vmaxKmh: r(rMax / KMH, 1), capKmh: r(F.handling.top / KMH, 1), nitroCapKmh: r(F.handling.nitroTop / KMH, 1) },
    engine: { t100: r(eTimes[0] ?? NaN), t160: r(eTimes[1] ?? NaN), t200: r(eTimes[2] ?? NaN), vmaxKmh: r(eMax / KMH, 1), capKmh: r(defaultParamArray()[0] / KMH, 1) },
  };
}

function braking() {
  const v0 = 100 * KMH;
  const start = straightStart(200);
  const rc = racingCar({ distance: start, furthest: start, v: v0, gear: 3 });
  let rt0 = 0;
  const d0 = rc.distance;
  while (rc.v > 0 && rt0 < 20) {
    D.driveCar(rc, keys(0, 1, 0), RDT);
    rt0 += RDT;
  }
  const rDist = rc.distance - d0;
  const e = engineAt(v0);
  const t0 = tel(e.raw, e.id);
  const z0 = t0[8];
  const v1 = t0[1];
  let et = 0;
  e.raw.set_input(0, -1, 0);
  while (tel(e.raw, e.id)[1] > 0.05 && et < 20) {
    e.raw.step();
    et += EDT;
  }
  const eDist = Math.abs(tel(e.raw, e.id)[8] - z0);
  e.engine.dispose();
  return {
    input: 'Vollbremsung aus 100 km/h bis Stillstand',
    racing: { distanceM: r(rDist), timeS: r(rt0), meanDecel: r(v0 / rt0), specBrake: F.handling.brake },
    engine: { distanceM: r(eDist), timeS: r(et), startKmh: r(v1 / KMH, 1), meanDecel: r(v1 / et), specBrake: defaultParamArray()[2] },
  };
}

/** Racing: the project's own autopilot (simulate.js logic) over one lap; max sustained curve·v². */
function cornering() {
  const rc = racingCar();
  let maxLat = 0;
  let atSpeed = 0;
  let contacts = 0;
  const lap = R.length;
  for (let t = 0; t < 240 && rc.distance < lap; t += RDT) {
    const c = R.drivingTurn(rc.distance + rc.v * 0.18, rc.x);
    const correction = c * rc.v ** 2 * 0.285 + rc.x * 2.7 + rc.lateral * 0.35;
    const k = new Set<string>(rc.v > D.brakeSpeed(rc.distance + 9, rc.x) ? 's' : 'w');
    if (Math.abs(correction) > 1) k.add(correction > 0 ? 'a' : 'd');
    D.driveCar(rc, k, RDT);
    if (rc.contact) contacts++;
    const lat = Math.abs(R.drivingTurn(rc.distance, rc.x)) * rc.v ** 2;
    if (!rc.contact && Math.abs(rc.slip) < 0.2 && lat > maxLat) [maxLat, atSpeed] = [lat, rc.v];
  }
  // Engine: full steering lock at constant throttle demand, rising speed;
  // steady-state lateral acceleration v·yawRate while not drifting.
  const rows = [];
  let eMax = 0;
  for (const kmh of [40, 60, 80, 100, 130]) {
    const e = engineAt(kmh * KMH);
    // Hold speed roughly: partial throttle, full right lock for 3 s.
    let lat = 0;
    let drift = false;
    let radius = 0;
    for (let i = 0; i < 180; i++) {
      const v = tel(e.raw, e.id)[1];
      e.raw.set_input(1, v < kmh * KMH ? 0.6 : 0, 0);
      e.raw.step();
      if (i > 120) {
        const s = tel(e.raw, e.id);
        lat = Math.abs(s[1] * s[5]);
        radius = Math.abs(s[1] / (s[5] || 1e-9));
        drift ||= s[6] > 0.5;
      }
    }
    if (!drift) eMax = Math.max(eMax, lat);
    rows.push({ kmh, latAccel: r(lat), radiusM: r(radius, 1), drifting: drift });
    e.engine.dispose();
  }
  return {
    input: 'Racing: eigener Autopilot (simulate.js-Logik) über eine Runde; Engine: volles Lenkrad bei konstanter Geschwindigkeit',
    racing: { maxLatAccel: r(maxLat), atKmh: r(atSpeed / KMH, 1), contactTicks: contacts, specGrip: F.handling.grip },
    engine: { maxLatAccelNoDrift: r(eMax), sweep: rows, specGrip: defaultParamArray()[12] },
  };
}

function drift() {
  const v0 = 90 * KMH;
  // Racing needs a bend to hold a drift (chassis.js: carrying requires curve);
  // pick the tightest bend and start just before it.
  let bend = 0;
  let c = 0;
  for (let d = 50; d < R.length - 100; d += 2) if (Math.abs(R.turn(d)) > c) [bend, c] = [d, Math.abs(R.turn(d))];
  const dir = Math.sign(R.turn(bend)) || 1;
  const start = bend - 40;
  const rc = racingCar({ distance: start, furthest: start, v: v0, gear: 4 });
  const steer = dir > 0 ? 1 : -1;
  let rPeak = 0;
  let rTime = 0;
  const rv0 = rc.v;
  for (let i = 0; i < 2.5 / RDT; i++) {
    const hand = i * RDT < 0.4;
    D.driveCar(rc, keys(1, 0, i * RDT < 1.5 ? steer : 0, hand), RDT);
    rPeak = Math.max(rPeak, rc.angle);
    if (Math.abs(rc.slip) > 0.24) rTime += RDT;
  }
  const e = engineAt(v0);
  const ev0 = tel(e.raw, e.id)[1];
  let ePeak = 0;
  let eTime = 0;
  for (let i = 0; i < 2.5 / EDT; i++) {
    const hand = i * EDT < 0.4;
    e.raw.set_input(i * EDT < 1.5 ? 1 : 0, 1, hand ? 1 : 0);
    e.raw.step();
    const s = tel(e.raw, e.id);
    ePeak = Math.max(ePeak, (Math.abs(Math.atan2(s[2], Math.abs(s[1]) + 1e-6)) * 180) / Math.PI);
    if (s[6] > 0.5) eTime += EDT;
  }
  const ev1 = tel(e.raw, e.id)[1];
  e.engine.dispose();
  return {
    input: '90 km/h, Handbremse 0,4 s + Vollgas + volles Lenkrad 1,5 s, dann geradeaus (Racing: vor der engsten Kurve, d=' + start + ')',
    racing: { peakAngleDeg: r(rPeak, 1), driftTimeS: r(rTime), speedLossKmh: r((rv0 - rc.v) / KMH, 1) },
    engine: { peakAngleDeg: r(ePeak, 1), driftTimeS: r(eTime), speedLossKmh: r((ev0 - ev1) / KMH, 1) },
  };
}

function collision() {
  const v0 = 100 * KMH;
  // Racing: on a straight, steer into the barrier and measure the impact.
  const start = straightStart(400);
  const rc = racingCar({ distance: start, furthest: start, v: v0, gear: 4 });
  let rBefore = 0;
  let rAfter = 0;
  let hitAt = -1;
  for (let i = 0; i < 4 / RDT; i++) {
    const was = rc.contact;
    if (!was) rBefore = rc.v;
    D.driveCar(rc, keys(1, 0, hitAt < 0 ? 1 : 0), RDT);
    if (rc.contact && hitAt < 0) hitAt = i;
    if (hitAt >= 0 && i === hitAt + Math.round(0.5 / RDT)) rAfter = rc.v;
  }
  // Engine: static wall at 30° (glancing, like the racing barrier) and 60°
  // to the driving direction, same speed. Box yaw θ turns its normal to
  // (sin θ, cos θ); the angle between path (+Z) and wall surface is 90°-θ.
  const engineHit = (surfaceDeg: number) => {
    const yaw = ((90 - surfaceDeg) * Math.PI) / 180;
    const e = engineCar([[0, 1, 40, 40, 1, 0.5, yaw]]);
    e.raw.reset_vehicle(e.id, 0, 0.5, -200, 0);
    const n = [Math.sin(yaw), Math.cos(yaw)];
    let before = 0;
    let after = 0;
    let hit = -1;
    let tunnelled = false;
    for (let i = 0; i < 20 / EDT; i++) {
      const s0 = tel(e.raw, e.id);
      e.raw.set_input(0, hit < 0 && s0[1] < v0 ? 1 : 0, 0);
      e.raw.step();
      const s = tel(e.raw, e.id);
      const sp0 = Math.hypot(s0[1], s0[2]);
      if (hit < 0 && sp0 - Math.hypot(s[1], s[2]) > 1.5) [hit, before] = [i, sp0];
      if (hit >= 0 && i === hit + 30) after = Math.hypot(s[1], s[2]);
      if (s[7] * n[0] + (s[8] - 40) * n[1] > 1.5) tunnelled = true;
      if (hit >= 0 && i > hit + 30) break;
    }
    e.engine.dispose();
    return { surfaceDeg, beforeKmh: r(before / KMH, 1), after05sKmh: r(after / KMH, 1), retained: r(after / (before || 1)), tunnelled };
  };
  return {
    input: 'Racing: 100 km/h, voll in die Streckenbegrenzung lenken; Engine: 100 km/h gegen eine statische Wand unter 30° und 60°',
    racing: { model: 'Seitenbegrenzung (limits), kein Körper', beforeKmh: r(rBefore / KMH, 1), after05sKmh: r(rAfter / KMH, 1), retained: r(rAfter / rBefore) },
    engine: { model: 'Fahrzeug-Kollider (Kugel + Span) gegen statische OBB, Gas los beim Aufprall', hits: [engineHit(30), engineHit(60)] },
  };
}


/** Same input over the same wall-clock time at different display frame rates. */
function frameRate() {
  const autopilot = (rc: RCar) => {
    const c = R.drivingTurn(rc.distance + rc.v * 0.18, rc.x);
    const correction = c * rc.v ** 2 * 0.285 + rc.x * 2.7 + rc.lateral * 0.35;
    const k = new Set<string>(rc.v > D.brakeSpeed(rc.distance + 9, rc.x) ? 's' : 'w');
    if (Math.abs(correction) > 1) k.add(correction > 0 ? 'a' : 'd');
    return k;
  };
  const racingAt = (fps: number) => {
    const rc = racingCar();
    const frame = 1 / fps;
    // main.js: steps = ceil(dt*120), each drive(dt/steps); input sampled per frame.
    const steps = Math.ceil(frame * 120);
    for (let f = 0; f < 30 * fps; f++) {
      const k = autopilot(rc);
      for (let i = 0; i < steps; i++) D.driveCar(rc, k, frame / steps);
    }
    return { fps, distanceM: r(rc.distance, 3), x: r(rc.x, 3), kmh: r(rc.v / KMH, 2) };
  };
  const rows = [30, 60, 144].map(racingAt);
  // Replay the very same 60 Hz commands, independent of display sampling.
  const source = racingCar();
  const commands = Array.from({ length: 1800 }, () => {
    const keys = autopilot(source);
    for (let i = 0; i < 2; i++) D.driveCar(source, keys, RDT);
    return keys;
  });
  const replay = (fixed: boolean, stall = false) => [30, 60, 144].map(fps => {
    const car = racingCar();
    const clock = bindSimulation({ hz: 120, legacy({x,y}, _, dt) {
      const keys = new Set([y > 0 ? 'w' : 's']);
      if (x) keys.add(x < 0 ? 'a' : 'd');
      D.driveCar(car, keys, dt);
    }});
    if (fixed) commands.forEach((keys,i) => clock.enqueue(i * 2, {
      x: +keys.has('d') - +keys.has('a'), y: keys.has('w') ? 1 : -1, actions: 0,
    }));
    let units = 0;
    for (let frame = 0; frame < 30 * fps; frame++) {
      if (fixed) {
        if (!stall || frame < 10 * fps || frame >= 11 * fps)
          clock.advance(Math.round((frame + 1) * 1e6 / fps));
        continue;
      }
      // Split variable frames at command boundaries to prevent input jitter.
      const end = (frame + 1) * 120;
      while (units < end) {
        const index = Math.floor(units / (2 * fps));
        const limit = Math.min(end, (index + 1) * 2 * fps);
        const steps = Math.ceil((limit - units) / fps);
        const dt = (limit - units) / (steps * fps * 120);
        for (let i = 0; i < steps; i++) D.driveCar(car, commands[index], dt);
        units = limit;
      }
    }
    if (![car.distance, car.x, car.v].every(Number.isFinite) ||
        (fixed && (clock.tick !== 3600 || car.distance !== source.distance || car.x !== source.x || car.v !== source.v))) {
      throw new Error('Racing reference replay diverged at ' + fps);
    }
    return { fps, distanceM: r(car.distance, 4), x: r(car.x, 4), kmh: r(car.v / KMH, 3) };
  });
  const spread = Math.max(...rows.map((x) => x.distanceM!)) - Math.min(...rows.map((x) => x.distanceM!));
  // Engine: fixed 60 Hz tick; the display rate only changes how many ticks
  // run per frame, so the state after 30 s is identical by construction.
  const engineAt = (fps: number) => {
    const e = engineCar();
    let acc = 0;
    let ticks = 0;
    for (let f = 0; f < 30 * fps; f++) {
      acc += 1 / fps;
      while (acc >= EDT - 1e-9 && ticks < 1800) {
        e.raw.set_input(Math.sin(ticks * 0.02), 1, 0);
        e.raw.step();
        acc -= EDT;
        ticks++;
      }
    }
    const h = e.raw.state_hash();
    e.engine.dispose();
    return { fps, ticks, hash: String(h) };
  };
  const eng = [30, 60, 144].map(engineAt);
  return {
    input: '30 s Autopilot (Racing) bzw. Sinus-Lenkung (Engine) bei 30/60/144 FPS',
    racing: { runs: rows, distanceSpreadM: r(spread, 3) },
    sameCommands: { variable: replay(false), fixed120: replay(true), oneSecondStall: replay(true,true) },
    engine: { runs: eng, identical: new Set(eng.map((x) => x.hash)).size === 1 },
  };
}

// --- Performance ------------------------------------------------------------------

function timeLoop(n: number, warm: number, f: (i: number) => void) {
  for (let i = 0; i < warm; i++) f(i);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    f(i);
    out[i] = performance.now() - t;
  }
  const s = summarize(Array.from(out));
  return { median: r(s.median * 1000, 2), p95: r(s.p95 * 1000, 2), p99: r(s.p99 * 1000, 2), unit: 'µs' };
}

function performanceRuns() {
  const ticks = quick ? 5000 : 100_000;
  // Racing: player + 5 bots over the lap (as simulate.js), autopilot input.
  const rc = racingCar();
  const bots = Array.from({ length: 5 }, (_, i) => ({ d: 15 + i * 10, i, x: i % 2 ? 4.5 : -4.5 }));
  let tRacing = 0;
  const racingTick = () => {
    if (rc.distance > R.length * 2.5) Object.assign(rc, racingCar());
    const c = R.drivingTurn(rc.distance + rc.v * 0.18, rc.x);
    const correction = c * rc.v ** 2 * 0.285 + rc.x * 2.7 + rc.lateral * 0.35;
    const k = new Set<string>(rc.v > D.brakeSpeed(rc.distance + 9, rc.x) ? 's' : 'w');
    if (Math.abs(correction) > 1) k.add(correction > 0 ? 'a' : 'd');
    D.driveCar(rc, k, RDT);
    tRacing += RDT;
  };
  const racingCarOnly = timeLoop(ticks, 2000, racingTick);
  const racingFrame = timeLoop(Math.floor(ticks / 2), 1000, () => {
    racingTick();
    racingTick();
    D.advanceBots(bots, rc, tRacing, 1 / 60);
  });
  // Engine: one vehicle on an open plane, 60 Hz, scripted steering.
  const e = engineCar();
  const engineStep = timeLoop(ticks, 2000, (i) => {
    e.raw.set_input(Math.sin(i * 0.01), 1, 0);
    e.raw.step();
  });
  const engineFrame = timeLoop(Math.floor(ticks / 2), 1000, (i) => {
    e.raw.set_input(Math.sin(i * 0.01), 1, 0);
    e.raw.step();
    e.engine.syncTransforms();
    tel(e.raw, e.id);
  });
  // WASM boundary: trivial getter calls, and the same vehicle model in JS
  // (TS reference implementation, identical formulas) vs. WASM step.
  const calls = 200_000;
  let sink = 0;
  let t0 = performance.now();
  for (let i = 0; i < calls; i++) sink += e.raw.tick;
  const callNs = ((performance.now() - t0) / calls) * 1e6;
  t0 = performance.now();
  for (let i = 0; i < calls; i++) e.raw.set_input(0.1, 1, 0);
  const inputNs = ((performance.now() - t0) / calls) * 1e6;
  e.engine.dispose();
  const ref = new ReferenceVehicles(1, defaultParamArray());
  const jsModel = timeLoop(ticks, 2000, (i) => ref.step(Math.sin(i * 0.01), 1, 0, EDT));
  return {
    ticks,
    racing: { driveCar120Hz: racingCarOnly, frame60Hz: { ...racingFrame, note: '2 Substeps driveCar + advanceBots(5)' } },
    engine: { step60Hz: engineStep, frame60Hz: { ...engineFrame, note: 'set_input + step + syncTransforms + Telemetrie' } },
    wasm: { getterCallNs: r(callNs, 1), setInputCallNs: r(inputNs, 1), sameModelInJs: jsModel, sink: sink > -1 },
  };
}

// --- Run ------------------------------------------------------------------------------

const t = performance.now();
const result = {
  ok: true,
  racingCourse: R.course?.id ?? R.course?.name,
  racingLengthM: r(R.length, 0),
  scenarios: { acceleration: acceleration(), braking: braking(), cornering: cornering(), drift: drift(), collision: collision(), frameRate: frameRate() },
  performance: performanceRuns(),
  environment: { node: process.version, quick },
  ms: Math.round(performance.now() - t),
};
console.log(asJson ? JSON.stringify(result) : JSON.stringify(result, null, 2));
