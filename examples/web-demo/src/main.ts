import { animationScene } from './scenes/animation.ts';
import {gameScene} from './scenes/game.ts';
import { characterScene } from './scenes/character.ts';
import { sandboxScene } from './scenes/sandbox.ts';
import './style.css';
import * as wasm from '@engine-wasm';
import { benchCharacters, benchCollision, benchPhysics, benchStress, benchVehicles, type CharacterBenchOptions, type PhysicsBenchOptions, type StressBenchOptions, type VehicleBenchOptions } from '../../../packages/engine-runtime/src/bench.ts';
import { loadRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { RollingSamples, round, summarize, type TimingSummary } from '../../../packages/engine-runtime/src/stats.ts';
import { Atmosphere } from './ambience.ts';
import { GameHud } from './hud.ts';
import { buildProfiler } from './profiler.ts';
import { preferences, readSettings } from './preferences.ts';
import { PlayerInput, isTyping } from './input.ts';
import { buildInspector } from './inspector.ts';
import { buildReplayControls } from './replay-controls.ts';
import { replayDirector } from './director.ts';
import { exploreScene } from './scenes/explore.ts';
import { formaScene } from './scenes/forma.ts';
import { foundationScene } from './scenes/foundation.ts';
import { racingScene } from './scenes/racing.ts';
import { setStressCount, stressScene } from './scenes/stress.ts';
import type { DemoScene, SceneDefinition, SceneContext } from './scenes/types.ts';
import { buildTools } from './tools.ts';
import { byId } from './ui.ts';
import { Viewport, type CameraMode } from '@kern/renderer-three';
import { CAMERA_PRESETS } from '../../../packages/engine-runtime/src/camera/presets.ts';
import { spatialCamera } from '../../../packages/engine-runtime/src/camera/engine-collide.ts';

const SCENES: SceneDefinition[] = [foundationScene, gameScene, stressScene, racingScene, formaScene, exploreScene, sandboxScene, characterScene, animationScene];

const runtime = await loadRuntime(wasm);
const cfg=readSettings();
const viewport = new Viewport(byId('viewport'), cfg.quality);
const atmosphere=new Atmosphere(viewport,cfg);
const keyboard=new PlayerInput(viewport.renderer.domElement,cfg);
const hud=new GameHud(byId('game-strip'));

const ui = {
  scene: byId<HTMLSelectElement>('scene-select'),
  play: byId<HTMLButtonElement>('btn-play'),
  step: byId<HTMLButtonElement>('btn-step'),
  reset: byId<HTMLButtonElement>('btn-reset'),
  tick: byId<HTMLSelectElement>('tick-select'),
  camera: byId<HTMLSelectElement>('camera-select'),
  debug: byId<HTMLInputElement>('debug-toggle'),
  status: byId('status'),
  perf: byId('perf'),
  settings: byId('scene-settings'),
  sidebar: byId('sidebar'),
};

let scene: DemoScene | null = null;
let sceneId = new URLSearchParams(location.search).get('scene') ?? SCENES[0].id;
let running = false;
const director = replayDirector(runtime,viewport,ui.camera);
let selectedId = 0;
let tickRate = Number(ui.tick.value);
const inspector = buildInspector(viewport.scene, runtime.memory, id => { selectedId = id; });
const profiler = buildProfiler(viewport.renderer.getContext() as WebGL2RenderingContext,
  () => ({ scene: sceneId, tickRate, running }), tick => replay.jump(tick));

// --- Scene management ---------------------------------------------------
let loading: AbortController | null = null;

function lockSetup(locked:boolean) {
  ui.tick.disabled=ui.reset.disabled=locked;
  for(const el of ui.settings.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')) {
    if(locked && !el.disabled && !el.hasAttribute('data-recordable')){
      el.dataset.replayLock='1';
      el.disabled=true;
    } else if(!locked && el.dataset.replayLock){
      el.disabled=false;
      delete el.dataset.replayLock;
    }
  }
}

async function loadScene(id: string, seeking = false, playback?: SceneContext['playback']): Promise<void> {
  if (!seeking) director.close();
  lockSetup(false);
  const def = SCENES.find((s) => s.id === id) ?? SCENES[0];
  loading?.abort();
  const load = new AbortController();
  loading = load;
  scene?.dispose();
  scene = null;
  viewport.clearScene();
  ui.status.textContent = 'lädt…';
  atmosphere.reset(def.id);
  ui.settings.replaceChildren();
  if (!seeking) selectedId = 0;
  inspector.clear(seeking);
  sceneId = def.id;
  ui.scene.value = def.id;
  perf.clear();
  profiler.reset();
  let created: DemoScene;
  try {
    created = await def.create({
      playback,
      runtime,
      viewport, atmosphere,
      settings: ui.settings,
      tickRate,
      rebuild: () => void loadScene(sceneId),
      profileStep: () => step(true),
      signal: load.signal,
      progress:(done,total,bytes)=>{
        if(!load.signal.aborted)ui.status.textContent='Welt · '+done+'/'+total+' · '+(bytes/1048576).toFixed(1)+' MiB'
      },
    });
  } catch (e) {
    if (load.signal.aborted) return; // superseded by a newer load
    const err = e as Error & { code?: string };
    console.error(e);
    const box = document.createElement('section');
    box.className = 'section error';
    box.innerHTML = '<h2>Szene konnte nicht geladen werden</h2>';
    const msg = document.createElement('pre');
    msg.textContent = `${err.code ? `[${err.code}] ` : ''}${err.message}`;
    box.append(msg);
    if(def===gameScene) ui.settings.append(box);
    else ui.settings.replaceChildren(box);
    ui.status.textContent = `Fehler: ${err.code ?? err.name}`;
    return;
  }
  if (load.signal.aborted) {
    // Defensive: a scene that ignored the signal is dropped here.
    created.dispose();
    return;
  }
  scene = created;
  setRunning(running);
  viewport.debug.visible = ui.debug.checked;
  viewport.rig.collide = spatialCamera(created.engine.raw,runtime.memory,()=>created.cameraEntity?.()??0);
  viewport.setCameraMode(created.preferredCamera ?? def.preferredCamera ?? 'orbit', created.cameraTarget?.());
  ui.camera.value = viewport.cameraMode;
}

function setRunning(value: boolean): void {
  if (!value) atmosphere.sound?.resetVehicle();
  if (running !== value) profiler.reset();
  running = value;
  ui.play.textContent = running ? '❚❚ Pause' : '▶ Play';
  ui.play.classList.toggle('active', running);
  ui.status.textContent = running ? 'läuft' : 'pausiert';
}

function step(profile=false): Float64Array | undefined {
  if (!scene || replay.busy()) return;
  setRunning(false);
  if (!scene.engine.raw.playback_status()[0]) applyInput();
  if(profile)return scene.engine.raw.profile_step();
  scene.engine.raw.step();
  return undefined;
}

function reset(): void {
  if(ui.reset.disabled) return;
  scene?.reset();
  inspector.clear();
  profiler.reset();
  selectedId = 0;
}

let freeMove: [number, number, number] | undefined;
let freeFast = false;

function applyInput(dt=1/60): void {
  if (!scene) return;
  const raw = keyboard.sample();
  viewport.look(raw.lookX*dt*2.7,raw.lookY*dt*2.7);
  if (viewport.cameraMode === 'free') {
    // Free camera takes WASD; the game gets no input meanwhile.
    freeMove = [raw.x, 0, raw.y];
    freeFast = !!raw.keys?.shift;
    scene.engine.raw.set_input(0, 0, 0);
    return;
  }
  freeMove = undefined;
  const input = scene.input ? scene.input(raw) : raw;
  scene.engine.raw.set_input(input.x, input.y, input.actions);
}

preferences(viewport,atmosphere,keyboard,()=>running,setRunning);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) atmosphere.sound?.resetVehicle();
});

// --- UI wiring ------------------------------------------------------------
for (const s of SCENES) ui.scene.append(new Option(s.label, s.id));
ui.scene.addEventListener('change', () => { ui.scene.blur(); void loadScene(ui.scene.value); });
ui.play.addEventListener('click', () => (setRunning(!running), ui.play.blur()));
ui.step.addEventListener('click', () => (step(), ui.step.blur()));
ui.reset.addEventListener('click', () => (reset(), ui.reset.blur()));
ui.tick.addEventListener('change', () => {
  tickRate = Number(ui.tick.value);
  profiler.reset();
  if(sceneId==='game') void loadScene(sceneId);
  else scene?.engine.raw.set_tick_rate(tickRate);
});
ui.camera.append(new Option('Kamera: Szene (Orbit)', 'orbit'));
for (const p of CAMERA_PRESETS) ui.camera.append(new Option(`Kamera: ${p.label}`, p.id));
const CAMERA_CYCLE: CameraMode[] = ['orbit', ...CAMERA_PRESETS.map((p) => p.id)];
ui.camera.addEventListener('change', () => {
  director.select(ui.camera.value, scene?.cameraTarget?.());
  ui.camera.blur();
});
ui.debug.addEventListener('change', () => (viewport.debug.visible = ui.debug.checked));
const replay = buildReplayControls(byId('replay-controls'), {
  director,
  runtime,
  scene: () => scene,
  sceneId: () => sceneId,
  async reload(id, rate, seeking, playback) {
    if (rate) {
      tickRate = rate;
      ui.tick.value = String(rate);
    }
    await loadScene(id, seeking, playback);
  },
  setRunning,lockSetup,
});
buildTools(byId('tools'), runtime, crossOriginIsolated);
byId('btn-sidebar').addEventListener('click', () => ui.sidebar.classList.toggle('hidden'));

window.addEventListener('keydown', (e) => {
  if (e.repeat || isTyping(e) || document.querySelector('dialog[open]')) return;
  if (e.code === 'KeyP') setRunning(!running);
  else if (e.code === 'KeyN') step();
  else if (e.code === 'KeyR') reset();
  else if (e.code === 'KeyV') {
    const next = ui.camera.value==='replay.director' ? 'vehicle.chase' :
      CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(viewport.cameraMode) + 1) % CAMERA_CYCLE.length];
    director.select(next,scene?.cameraTarget?.());
  }
});

let downAt = { x: 0, y: 0 };
viewport.renderer.domElement.addEventListener('pointerdown', (e) => (downAt = { x: e.clientX, y: e.clientY }));
viewport.renderer.domElement.addEventListener('pointerup', (e) => {
  // A click (not an orbit drag) selects an entity.
  if (!scene || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return;
  selectedId = scene.pick(e.clientX, e.clientY);
});

// --- Performance ------------------------------------------------------------
const WINDOW = 240;
const perf = {
  frame: new RollingSamples(WINDOW),
  sim: new RollingSamples(WINDOW),
  transfer: new RollingSamples(WINDOW),
  apply: new RollingSamples(WINDOW),
  render: new RollingSamples(WINDOW),
  steps: 0,
  clear() {
    for (const k of ['frame', 'sim', 'transfer', 'apply', 'render'] as const) this[k].clear();
  },
};

/** Optional recorder for automated measurements (window.playground.measure). */
let recorder: { left: number; rows: number[][]; done: (r: MeasureResult) => void } | null = null;

export interface MeasureResult {
  scene: string;
  entities: number;
  frames: number;
  fps: number;
  frameMs: TimingSummary;
  simMs: TimingSummary;
  transferMs: TimingSummary;
  applyMs: TimingSummary;
  renderMs: TimingSummary;
}

function measure(frames: number): Promise<MeasureResult> {
  return new Promise((done) => (recorder = { left: frames, rows: [], done }));
}

function finishMeasure(rows: number[][]): MeasureResult {
  const col = (i: number) => summarize(rows.map((r) => r[i]));
  const r4 = (s: TimingSummary): TimingSummary =>
    Object.fromEntries(Object.entries(s).map(([k, v]) => [k, round(v, 4)])) as unknown as TimingSummary;
  const frame = col(0);
  return {
    scene: sceneId,
    entities: scene?.engine.raw.entity_count ?? 0,
    frames: rows.length,
    fps: round(1000 / frame.mean, 1),
    frameMs: r4(frame),
    simMs: r4(col(1)),
    transferMs: r4(col(2)),
    applyMs: r4(col(3)),
    renderMs: r4(col(4)),
  };
}

let perfTimer = 0;
function showPerf(): void {
  const f = perf.frame.summary();
  const s = perf.sim.summary();
  const t = perf.transfer.summary();
  const a = perf.apply.summary();
  const r = perf.render.summary();
  const raw = scene?.engine.raw;
  const items: [string, string][] = [
    ['FPS', f.mean > 0 ? (1000 / f.mean).toFixed(0) : '–'],
    ['Frame', `${f.mean.toFixed(2)} / p95 ${f.p95.toFixed(2)} ms`],
    ['Simulation', `${s.mean.toFixed(3)} / p95 ${s.p95.toFixed(3)} ms`],
    ['WASM-Transfer', `${t.mean.toFixed(3)} ms`],
    ['Three-Upload', `${a.mean.toFixed(3)} ms`],
    ['Render (CPU)', `${r.mean.toFixed(2)} ms`],
    ['Ticks/Frame', String(perf.steps)],
    ['Entities', String(raw?.entity_count ?? 0)],
    ['Statics / Kontakte', `${raw?.static_count ?? 0} / ${raw?.contacts ?? 0}`],
    ['Ticks', String(raw?.tick ?? 0)],
    ['Sim-Zeit', `${(raw?.sim_time ?? 0).toFixed(2)} s`],
    ['Tickrate', `${Math.round(raw?.tick_rate ?? 0)} Hz`],
  ];
  if(sceneId==='sandbox' && raw) {
    const sleeping=raw.sleeping_count();
    items.push(['Aktiv / in Ruhe', (raw.entity_count-sleeping)+' / '+sleeping],
      ['Kandidatenpaare',String(raw.pair_candidates)],
      ['WASM-Speicher',(runtime.memory.buffer.byteLength/1048576).toFixed(1)+' MiB']);
  }
  ui.perf.replaceChildren(...items.flatMap(([k, v]) => [el('dt', k), el('dd', v)]));
}

function el(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

// --- Frame loop -------------------------------------------------------------
let last = performance.now();
let inspectorTimer = 0;

function frame(now: number): void {
  const frameMs = Math.max(0,now - last);
  const dt = Math.min(frameMs / 1000, 0.25);
  last = now;
  // Hold the previous image while rebuilding or advancing to a clip boundary.
  if (replay.busy() && director.highlights.active) {
    requestAnimationFrame(frame);
    return;
  }

  let simMs = 0;
  let transferMs = 0;
  let applyMs = 0;
  if (scene) {
    perf.steps = 0;
    if (running && !replay.busy()) {
      applyInput(dt);
      const t0 = performance.now();
      perf.steps = replay.update(scene.engine.raw,frameMs / 1000);
      simMs = performance.now() - t0;
    }
    if(sceneId==='stress') viewport.updateCamera(dt,undefined,freeMove,freeFast);
    const t1 = performance.now();
    const snapshot = scene.transfer();
    const t2 = performance.now();
    scene.apply(snapshot);
    const t3 = performance.now();
    transferMs = t2 - t1;
    applyMs = t3 - t2;
    if (++inspectorTimer % 6 === 0 || (!running && ui.debug.checked)) {
      inspector.update(scene.engine.raw, snapshot.ids, selectedId, ui.debug.checked);
    }
    scene.frame?.(dt);
    const target=scene.cameraTarget?.();
    if(sceneId!=='stress') viewport.updateCamera(dt,target,freeMove,freeFast,director.shot(scene.engine.raw.tick,target));
    if(scene.prepareView){
      const start=performance.now();
      scene.prepareView();
      applyMs+=performance.now()-start;
    }
    atmosphere.frame(scene.engine.raw.sim_time,dt,running && !document.hidden && !replay.busy(),target?.position);
    const q=viewport.camera.quaternion;
    const heading=Math.atan2(-2*(q.x*q.z+q.w*q.y),1-2*(q.y*q.y+q.x*q.x));
    hud.update(now,ui.scene.selectedOptions[0].text,keyboard.connected,target?heading:undefined,scene.hudMode?.()??'');
  }
  const query = scene && !replay.busy() ? profiler.begin() : false;
  const r0 = performance.now();
  viewport.adapt(now,running&&!document.hidden&&!recorder)
  viewport.render();
  const renderMs = performance.now() - r0;
  if (query !== false && scene) {
    const { calls, triangles } = viewport.renderer.info.render;
    profiler.end(query, { tick: scene.engine.raw.tick, frameMs, simMs, transferMs, applyMs,
      renderMs, gpuMs: null, calls, triangles, wasmBytes: runtime.memory.buffer.byteLength });
  }

  perf.frame.push(frameMs);
  perf.sim.push(simMs);
  perf.transfer.push(transferMs);
  perf.apply.push(applyMs);
  perf.render.push(renderMs);

  if (recorder) {
    recorder.rows.push([frameMs, simMs, transferMs, applyMs, renderMs]);
    if (--recorder.left <= 0) {
      const { rows, done } = recorder;
      recorder = null;
      done(finishMeasure(rows));
    }
  }

  if (now - perfTimer > 250) {
    perfTimer = now;
    showPerf();
    profiler.refresh();
  }
  requestAnimationFrame(frame);
}

window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  loading?.abort();
  scene?.dispose();
  scene = null;
  atmosphere.sound?.dispose();
  viewport.dispose();
});
await loadScene(sceneId);
setRunning(new URLSearchParams(location.search).has('run'));
requestAnimationFrame(frame);

// Handle for automated browser checks and benchmarks.
Object.assign(window, {
  playground: {
    viewport,
    runtime,
    memory:runtime.memory,
    get scene() {
      return scene;
    },
    loadScene,
    setRunning,
    step,
    reset,
    measure,
    setStressCount,
    select: (id: number) => (selectedId = id),
    benchStress: (opts: StressBenchOptions) => benchStress(runtime, opts),
    benchVehicles: (opts: VehicleBenchOptions) => benchVehicles(runtime, opts),
    benchPhysics: (opts: PhysicsBenchOptions) => benchPhysics(runtime, opts),
    benchCharacters: (opts: CharacterBenchOptions) => benchCharacters(runtime, opts),
    benchCollision: (opts: Parameters<typeof benchCollision>[1]) => benchCollision(runtime, opts),
    isolated: crossOriginIsolated,
  },
});
