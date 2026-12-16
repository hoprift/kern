// Automated driving tests. Each script feeds identical per-tick inputs to
// the Rust vehicle (via wasm) and to the TypeScript reference, checks
// physical expectations and reports the Rust↔JS deviation.
import { EngineBridge, type EngineRuntime } from './engine-bridge.ts';
import { HANDBRAKE, ReferenceVehicles } from './vehicle-reference.ts';
import { defaultParamArray } from './vehicle-params.ts';
import { round } from './stats.ts';

export type TickInput = [x: number, y: number, actions: number];

export interface DriveScript {
  id: string;
  description: string;
  ticks: number;
  input(tick: number): TickInput;
  checks(m: DriveMetrics): Check[];
}

export interface Check {
  id: string;
  pass: boolean;
  value: number | boolean;
  expect: string;
}

export interface DriveMetrics {
  maxSpeed: number;
  minForwardSpeed: number;
  finalSpeed: number;
  maxLateral: number;
  everDrifted: boolean;
  finalYaw: number;
  finalX: number;
  finalZ: number;
  /** First tick (≥ markTick) at which forward speed reached ≤ 0, or -1. */
  stopTick: number;
  /** Distance travelled between markTick and stopTick (m). */
  stopDistance: number;
  /** First tick at which forward speed exceeded 100 km/h, or -1. */
  tick100: number;
}

export interface DriveResult {
  id: string;
  pass: boolean;
  checks: Check[];
  rust: DriveMetrics;
  js: DriveMetrics;
  deviation: { maxPosition: number; maxSpeed: number; finalYaw: number };
  rustStateHash: string;
}

const DT = 1 / 60;
const KMH100 = 100 / 3.6;
const BRAKE_AT = 300;

const check = (id: string, value: number | boolean, pass: boolean, expect: string): Check => ({
  id,
  pass,
  value: typeof value === 'number' ? round(value, 3) : value,
  expect,
});

export const DRIVE_SCRIPTS: DriveScript[] = [
  {
    id: 'accelerate',
    description: 'Vollgas 10 s: 0–100 km/h und Höchstgeschwindigkeit',
    ticks: 600,
    input: () => [0, 1, 0],
    checks: (m) => [
      check('0_100_s', m.tick100 * DT, m.tick100 > 0 && m.tick100 * DT < 4, '< 4 s'),
      check('top_speed_ms', m.maxSpeed, m.maxSpeed > 28 && m.maxSpeed < 42, '28–42 m/s'),
      check('straight', Math.abs(m.finalX), Math.abs(m.finalX) < 1e-3, 'keine Seitenabweichung'),
    ],
  },
  {
    id: 'brake',
    description: '5 s Vollgas, dann Vollbremsung bis Stillstand',
    ticks: BRAKE_AT + 180,
    input: (t) => (t < BRAKE_AT ? [0, 1, 0] : [0, -1, 0]),
    checks: (m) => [
      check('stop_distance_m', m.stopDistance, m.stopTick > 0 && m.stopDistance < 30, '< 30 m'),
      check('stop_time_s', (m.stopTick - BRAKE_AT) * DT, m.stopTick > 0 && (m.stopTick - BRAKE_AT) * DT < 1.5, '< 1.5 s'),
    ],
  },
  {
    id: 'reverse',
    description: '5 s rückwärts aus dem Stand',
    ticks: 300,
    input: () => [0, -1, 0],
    checks: (m) => [
      check('reverse_speed_ms', m.minForwardSpeed, m.minForwardSpeed < -7.5 && m.minForwardSpeed >= -8.05, '≈ −8 m/s (Limit)'),
      check('moves_backwards', m.finalZ, m.finalZ < -20, 'z < −20 m'),
    ],
  },
  {
    id: 'coast',
    description: '3 s Gas, dann ausrollen lassen',
    ticks: 180 + 2400,
    input: (t) => (t < 180 ? [0, 1, 0] : [0, 0, 0]),
    checks: (m) => [check('stops', m.finalSpeed, m.finalSpeed === 0, 'Stillstand durch Roll-/Luftwiderstand')],
  },
  {
    id: 'turn_right',
    description: 'Gas + Lenkung rechts',
    ticks: 240,
    input: (t) => (t < 60 ? [0, 1, 0] : [1, 0.6, 0]),
    checks: (m) => [
      check('yaw_negative', m.finalYaw, m.finalYaw < -0.5, 'Gierwinkel < −0.5 rad'),
      check('drives_right', m.finalX, m.finalX < -2, 'x < −2 m (rechts = −X)'),
    ],
  },
  {
    id: 'slalom',
    description: 'Slalom mit 70 % Gas',
    ticks: 600,
    input: (t) => [Math.sin((t * DT * Math.PI * 2) / 2), 0.7, 0],
    checks: (m) => [
      check('max_lateral_ms', m.maxLateral, m.maxLateral < 6, '< 6 m/s Querschlupf'),
      check('progress_m', m.finalZ, m.finalZ > 50, 'z > 50 m'),
    ],
  },
  {
    id: 'handbrake_drift',
    description: '3 s Gas, dann Handbremse + Lenkung',
    ticks: 180 + 60,
    input: (t) => (t < 180 ? [0, 1, 0] : [1, 1, HANDBRAKE]),
    checks: (m) => [
      check('drifted', m.everDrifted, m.everDrifted, 'Drift erkannt'),
      check('max_lateral_ms', m.maxLateral, m.maxLateral > 4, '> 4 m/s'),
    ],
  },
];

class MetricTracker {
  m: DriveMetrics = {
    maxSpeed: 0, minForwardSpeed: 0, finalSpeed: 0, maxLateral: 0, everDrifted: false,
    finalYaw: 0, finalX: 0, finalZ: 0, stopTick: -1, stopDistance: 0, tick100: -1,
  };
  private markX = 0;
  private markZ = 0;

  sample(tick: number, fwd: number, lat: number, yaw: number, x: number, z: number, drifting: boolean): void {
    const m = this.m;
    m.maxSpeed = Math.max(m.maxSpeed, fwd);
    m.minForwardSpeed = Math.min(m.minForwardSpeed, fwd);
    m.maxLateral = Math.max(m.maxLateral, Math.abs(lat));
    m.everDrifted ||= drifting;
    if (m.tick100 < 0 && fwd >= KMH100) m.tick100 = tick;
    if (tick === BRAKE_AT) {
      this.markX = x;
      this.markZ = z;
    }
    if (tick > BRAKE_AT && m.stopTick < 0 && fwd <= 0) {
      m.stopTick = tick;
      m.stopDistance = Math.hypot(x - this.markX, z - this.markZ);
    }
    m.finalSpeed = fwd;
    m.finalYaw = yaw;
    m.finalX = x;
    m.finalZ = z;
  }
}

/** Runs one script on Rust and on the TS reference with identical inputs. */
export function runDriveTest(runtime: EngineRuntime, script: DriveScript, params?: ArrayLike<number>): DriveResult {
  const p = params ?? defaultParamArray();
  const engine = new EngineBridge(runtime, 0, 60);
  try {
    const raw = engine.raw;
    const id = raw.spawn_vehicle(0, 0.5, 0, 0);
    raw.set_vehicle_params(id, Float32Array.from(p));
    const ref = new ReferenceVehicles(1, p);
    const rust = new MetricTracker();
    const js = new MetricTracker();
    let maxPos = 0;
    let maxSpeed = 0;
    for (let t = 0; t < script.ticks; t++) {
      const [x, y, a] = script.input(t);
      raw.set_input(x, y, a);
      raw.step();
      ref.step(x, y, a, DT);
      raw.vehicle_telemetry(id);
      const tel = new Float32Array(runtime.memory.buffer, raw.telemetry_ptr(), 9);
      rust.sample(t + 1, tel[1], tel[2], tel[4], tel[7], tel[8], tel[6] > 0.5);
      js.sample(t + 1, ref.forwardSpeed[0], ref.lateralSpeed[0], ref.yaw[0], ref.x[0], ref.z[0], ref.drifting[0] === 1);
      maxPos = Math.max(maxPos, Math.hypot(tel[7] - ref.x[0], tel[8] - ref.z[0]));
      maxSpeed = Math.max(maxSpeed, Math.abs(tel[1] - ref.forwardSpeed[0]));
    }
    const checks = script.checks(rust.m);
    const jsChecks = script.checks(js.m);
    checks.push(
      check('js_reference_agrees', jsChecks.every((c) => c.pass), jsChecks.every((c) => c.pass), 'TS-Referenz besteht dieselben Checks'),
      check('max_position_deviation_m', maxPos, maxPos < 0.05, '< 0.05 m Rust↔JS'),
    );
    return {
      id: script.id,
      pass: checks.every((c) => c.pass),
      checks,
      rust: roundMetrics(rust.m),
      js: roundMetrics(js.m),
      deviation: {
        maxPosition: round(maxPos, 6),
        maxSpeed: round(maxSpeed, 6),
        finalYaw: round(Math.abs(rust.m.finalYaw - js.m.finalYaw), 6),
      },
      rustStateHash: raw.state_hash(),
    };
  } finally {
    engine.dispose();
  }
}

export function runAllDriveTests(runtime: EngineRuntime, params?: ArrayLike<number>): DriveResult[] {
  return DRIVE_SCRIPTS.map((s) => runDriveTest(runtime, s, params));
}

function roundMetrics(m: DriveMetrics): DriveMetrics {
  const out = { ...m } as Record<string, number | boolean>;
  for (const [k, v] of Object.entries(out)) if (typeof v === 'number') out[k] = round(v, 4);
  return out as unknown as DriveMetrics;
}
