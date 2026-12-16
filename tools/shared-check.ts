import type { EngineRuntime } from '../packages/engine-runtime/src/engine-bridge.ts';
import { buildReplayScene, encodeMeta, runReplay, type ReplayMeta } from '../packages/engine-runtime/src/replay.ts';
import { RACING_SETUP } from '../packages/engine-runtime/src/track.ts';
import { settings, controls } from '../packages/engine-runtime/src/controls.ts';
import { WEATHER, SOUNDS, MIXES, EFFECTS } from '../packages/engine-runtime/src/environment.ts';

export function courseCheck(rt: EngineRuntime) {
  const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene: 'racing', setup: RACING_SETUP, tickRate: 60 };
  const { engine } = buildReplayScene(rt, meta);
  try {
    const raw = engine.raw;
    raw.start_recording(encodeMeta(meta), 60);
    raw.set_input(0, 0, 32);
    let contacts = 0,
      quadrants = 0;
    for (let i = 0; i < 3600; i++) {
      raw.step();
      contacts += raw.contacts;
      if (i % 30 === 0) {
        const m = engine.syncTransforms().data;
        quadrants |= 1 << ((m[0] > 0 ? 1 : 0) + (m[2] > 0 ? 2 : 0));
      }
    }
    const replay = runReplay(rt, raw.stop_recording());
    return {
      ok: replay.ok && contacts === 0 && quadrants === 15,
      contacts,
      quadrants,
      hash: replay.finalHash,
      ticks: replay.ticks,
      checkpoints: replay.checkpointsChecked,
    };
  } finally {
    engine.dispose();
  }
}
export function catalog() {
  return {
    ok: true,
    defaults: settings(),
    sounds: Object.keys(SOUNDS),
    effects: Object.keys(EFFECTS),
    weather: Object.keys(WEATHER),
    mixes: Object.keys(MIXES),
  };
}

export function padCheck() {
  const cfg = settings();
  const keyboard = controls(new Set(['KeyW', 'Space']), cfg);
  const controller = controls(new Set(), cfg, { axes: [0.03, -1, 0, 0], buttons: [{ value: 1 }] });
  return controller.x === keyboard.x && controller.y === keyboard.y && controller.keys.space === keyboard.keys.space;
}
