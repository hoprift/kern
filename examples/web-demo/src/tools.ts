import { benchStress, benchVehicles } from '../../../packages/engine-runtime/src/bench.ts';
import { runAllDriveTests } from '../../../packages/engine-runtime/src/drive-tests.ts';
import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { recordDriveScript, runReplay } from '../../../packages/engine-runtime/src/replay.ts';
import { button, el, section } from './ui.ts';

/** Sidebar "Werkzeuge": automated tests and benchmarks in the browser. */
export function buildTools(target: HTMLElement, runtime: EngineRuntime, isolated: boolean): void {
  const out = el('pre', { className: 'result', textContent: isolated ? '' : 'Hinweis: nicht cross-origin-isolated – Timer nur 0,1 ms genau.' });
  const run = (label: string, fn: () => unknown) => () => {
    out.textContent = `${label} läuft…`;
    // Let the browser paint the message before blocking.
    setTimeout(() => {
      try {
        out.textContent = format(fn());
      } catch (e) {
        out.textContent = `Fehler: ${(e as Error).message}`;
      }
    }, 30);
  };
  target.append(
    section(
      'Werkzeuge',
      el(
        'div',
        { className: 'buttons' },
        button('Fahrtests', run('Fahrtests', () => runAllDriveTests(runtime).map((r) => ({
          id: r.id, pass: r.pass, failed: r.checks.filter((c) => !c.pass).map((c) => c.id), maxDeviationM: r.deviation.maxPosition,
        }))), 'Automatisierte Fahrtests: Rust vs. TS-Referenz'),
        button('Replay-Test', run('Replay-Test', () => {
          const bytes = recordDriveScript(runtime, 'slalom');
          return { bytes: bytes.length, ...runReplay(runtime, bytes) };
        }), 'Slalom aufnehmen und reproduzierbar abspielen'),
        button('Stress-Bench', run('Stress-Benchmark', () => [100, 1000, 10000].map((count) => {
          const r = benchStress(runtime, { count });
          return { count, simMedian: r.simMs.median, simP95: r.simMs.p95, transferMedian: r.transferMs.median, transferP95: r.transferMs.p95 };
        })), 'Simulation + Transfer pro Tick, 100/1k/10k Entities'),
        button('Fahrzeug-Bench', run('Fahrzeug-Benchmark', () => [1, 100, 1000].map((count) => {
          const r = benchVehicles(runtime, { count });
          return { count, rust: r.rustSimMs.median, rustTransfer: r.rustSimTransferMs.median, rustTransferP95: r.rustSimTransferMs.p95, js: r.jsMs.median, jsP95: r.jsMs.p95, speedup: r.speedup };
        })), 'Rust/WASM vs. TypeScript-Referenz, Median/P95 ms pro Tick'),
      ),
      out,
    ),
  );
}

function format(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => JSON.stringify(v)).join('\n');
  return JSON.stringify(value, null, 1);
}
