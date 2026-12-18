import { cpus } from 'node:os';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { benchStress, benchVehicles } from '../packages/engine-runtime/src/bench.ts';
import { round, summarize } from '../packages/engine-runtime/src/stats.ts';
import { loadNodeRuntime } from './node-runtime.ts';

const runtime = await loadNodeRuntime();
const common = { warmup: 300, ticks: 1200, batch: 10 };
const stress = { ...common, count: 1000, seed: 71 };
const vehicles = { ...common, count: 64, runs: 1 };
const config = { version: 1, repeats: 5, stress, vehicles };
const environment = { platform: process.platform, arch: process.arch, cpu: cpus()[0].model, node: process.version };
const wasm = await readFile(new URL('../crates/engine-wasm/pkg/engine_wasm_bg.wasm', import.meta.url));
const wasmSha256 = createHash('sha256').update(wasm).digest('hex');

function run() {
  const swarm = benchStress(runtime, stress);
  const cars = benchVehicles(runtime, vehicles);
  return {
    hash: swarm.stateHash,
    timings: {
      swarmSim: swarm.simMs, swarmTransfer: swarm.transferMs,
      vehicleSim: cars.rustSimMs, vehicleWithTransfer: cars.rustSimTransferMs,
    },
  };
}

run(); // Discard the first complete run for JIT warmup.
const runs = Array.from({ length: config.repeats }, run);
const hash = runs[0].hash;
if (runs.some(r => r.hash !== hash)) throw Error('Abweichender Schwarmzustand');
const keys = Object.keys(runs[0].timings) as (keyof typeof runs[0]['timings'])[];
const metrics = keys.map(name => ({
  name,
  medianMs: summarize(runs.map(r => r.timings[name].median)).median,
  p95Ms: summarize(runs.map(r => r.timings[name].p95)).median,
  p99Ms: summarize(runs.map(r => r.timings[name].p99)).median,
}));

const file = process.argv[2];
const baseline = file ? JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) : null;
if (file && (JSON.stringify(baseline?.config) !== JSON.stringify(config) ||
    JSON.stringify(baseline.environment) !== JSON.stringify(environment) || baseline.hash !== hash)) {
  throw Error('Konfiguration, Umgebung oder Schwarmzustand weicht ab');
}
const comparison = baseline && metrics.map(({ name, medianMs, p95Ms }) => {
  const ref = baseline.metrics.find((m: { name: string }) => m.name === name);
  if (!(ref?.medianMs > 0 && ref.p95Ms > 0)) throw Error('Ungültige Referenz für ' + name);
  return { name, medianPercent: round(100 * (medianMs / ref.medianMs - 1), 2),
    p95Percent: round(100 * (p95Ms / ref.p95Ms - 1), 2) };
});
console.log(JSON.stringify({ config, environment, wasmSha256, hash, metrics, comparison, runs }, null, 2));
