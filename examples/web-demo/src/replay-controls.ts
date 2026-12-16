import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { decodeMeta, encodeMeta } from '../../../packages/engine-runtime/src/replay.ts';
import { installRound } from '../../../packages/engine-runtime/src/round.ts';
import { setCourseProfile } from './scenes/character.ts';
import { setTunedParams } from './scenes/racing.ts';
import type { DemoScene } from './scenes/types.ts';
import { button, el } from './ui.ts';

interface Deps {
  runtime: EngineRuntime;
  scene(): DemoScene | null;
  sceneId(): string;
  /** Rebuilds a scene from scratch, optionally with a fixed tick rate. */
  reload(id: string, tickRate?: number): Promise<void>;
  setRunning(running: boolean): void;
  lockSetup(locked:boolean):void;
}

const STORAGE_KEY = 'engine-playground-replay';

/** Top-bar replay controls: record, stop, play, save, load. */
export function buildReplayControls(target: HTMLElement, deps: Deps): void {
  let lastReplay: Uint8Array | null = loadStored();
  const status = el('span', { className: 'status mono' });
  const fileInput = el('input', { type: 'file', accept: '.rply,application/octet-stream', hidden: true });

  const say = (text: string) => (status.textContent = text);

  const record = button('● Rec', async () => {
    if (!deps.scene()?.replayMeta) return say('Szene ohne Replay-Unterstützung');
    const id=deps.sceneId();
    await deps.reload(id);
    const scene=deps.scene();
    if(!scene?.replayMeta || deps.sceneId()!==id) return say('Aufnahme abgebrochen');
    deps.lockSetup(true);
    scene.engine.raw.start_recording(encodeMeta(scene.replayMeta!()), 30);
    deps.setRunning(true);
  }, 'Aufnahme ab frischem Szenenstart');
  record.classList.add('rec');

  const stop = button('■', () => {
    const raw = deps.scene()?.engine.raw;
    if (!raw) return;
    deps.lockSetup(false);
    wasActive=false;
    if (raw.is_recording) {
      if(!raw.tick){raw.stop_recording();deps.setRunning(false);return say('Leere Aufnahme');}
      lastReplay = raw.stop_recording();
      store(lastReplay);
      deps.setRunning(false);
      say(`aufgenommen: ${summary(lastReplay).ticks} Ticks`);
    } else {
      raw.stop_playback();
      say('Gestoppt');
      deps.setRunning(false);
    }
  }, 'Aufnahme/Wiedergabe stoppen');

  const play = (bytes: Uint8Array) => async () => {
    try {
      const meta = decodeMeta(deps.runtime, bytes);
      if(meta.players) return say('Mehrspieler-Replay bitte in '+(meta.scene==='racing'?'Sprint':'Parcours')+' laden')
      if (meta.scene === 'drive') return say(`Szene „${meta.scene}“ hier nicht abspielbar`);
      if (meta.scene === 'character') setCourseProfile(meta.character);
      if (meta.scene === 'racing' || meta.scene === 'forma') setTunedParams(meta.vehicleParams);
      await deps.reload(meta.scene, meta.tickRate);
      const scene=deps.scene();
      if(!scene || deps.sceneId()!==meta.scene) return say('Wiedergabe abgebrochen');
      if(meta.rules){
        if(meta.scene==='explore') throw Error('Runden benötigen eine einzelne Figur oder ein Fahrzeug');
        installRound(scene.engine.raw,scene.engine.syncTransforms().ids[0],meta.rules);
      }
      const error = scene.engine.raw.start_playback(bytes);
      if (error) return say(`Fehler: ${error}`);
      deps.lockSetup(true);
      wasActive = true;
      deps.setRunning(true);
    } catch (e) {
      say(`Fehler: ${(e as Error).message}`);
    }
  };

  const playButton = button('▶ Replay', () => (lastReplay ? void play(lastReplay)() : say('kein Replay vorhanden')), 'Letztes Replay abspielen');
  const save = button('⤓', () => {
    if (!lastReplay) return say('kein Replay vorhanden');
    const url = URL.createObjectURL(new Blob([lastReplay as BlobPart], { type: 'application/octet-stream' }));
    const a = el('a', { href: url, download: `replay-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.rply` });
    a.click();
    URL.revokeObjectURL(url);
  }, 'Replay als Datei speichern');
  const load = button('⤒', () => fileInput.click(), 'Replay-Datei laden und abspielen');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const s = summary(bytes);
    if (!s.ok) return say(`ungültig: ${s.error}`);
    lastReplay = bytes;
    store(bytes);
    await play(bytes)();
  });

  target.append(record, stop, playButton, save, load, fileInput, status);

  let wasActive = false;
  setInterval(() => {
    const raw = deps.scene()?.engine.raw;
    if (!raw) return;
    if (raw.is_recording) return say(`● REC ${(raw.sim_time).toFixed(1)} s`);
    const [loaded, active, cursor, length, checked, diverged, divTick] = raw.playback_status();
    if (!loaded) {wasActive=false; return;}
    // Freeze the end state so it can be inspected (live input would change it).
    if (wasActive && !active) deps.setRunning(false);
    wasActive = active === 1;
    if (diverged) {
      const field=raw.playback_divergence().split(' ')[3];
      say('⚠ Abweichung bei Tick '+divTick+(field?' · '+field:''));
    }
    else if (active) say(`▶ ${cursor}/${length}`);
    else say(`✓ identisch (${checked} Checkpoints)`);
  }, 250);

  function summary(bytes: Uint8Array): { ok: boolean; ticks?: number; error?: string } {
    return JSON.parse(deps.runtime.wasm.replay_summary(bytes));
  }
}

function store(bytes: Uint8Array): void {
  try {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    localStorage.setItem(STORAGE_KEY, btoa(bin));
  } catch {
    // storage full or unavailable – the replay stays in memory
  }
}

function loadStored(): Uint8Array | null {
  try {
    const b64 = localStorage.getItem(STORAGE_KEY);
    return b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : null;
  } catch {
    return null;
  }
}
