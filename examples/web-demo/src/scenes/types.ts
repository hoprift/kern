import type { EngineBridge, EngineRuntime, Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import type { ReplayMeta } from '../../../../packages/engine-runtime/src/replay.ts';
import type { InputSample } from '../input.ts';
import type { CameraMode, Viewport } from '@kern/renderer-three';

export interface SceneContext {
  playback?: ReplayMeta;
  atmosphere: import('../ambience.ts').Atmosphere;
  runtime: EngineRuntime;
  viewport: Viewport;
  /** Sidebar area for scene-specific settings (cleared on switch). */
  settings: HTMLElement;
  tickRate: number;
  /** Ask the app to rebuild the scene (e.g. after a setting changed). */
  rebuild(): void;
  /** Pause and advance the active scene by one instrumented tick. */
  profileStep(): Float64Array | undefined;
  /**
   * Aborted when another scene load starts. Async scenes must check it
   * after every await and not touch the viewport once it is aborted.
   */
  signal: AbortSignal;
  progress?:(loaded:number,total:number,bytes:number)=>void;
}

export type { CameraTarget } from '@kern/renderer-three';
import type { CameraTarget } from '@kern/renderer-three';

/**
 * One playground scene. The app owns the frame loop and timing; a scene
 * owns its engine instance and the three.js objects mirroring it.
 */
export interface DemoScene {
  readonly preferredCamera?:CameraMode;
  readonly engine: EngineBridge;
  readonly source?: { layout: import('../../../../packages/engine-runtime/src/track.ts').TrackLayout; revision:string };
  /** Rebuilds the world from scratch (seeded, reproducible). */
  reset(): void;
  clearTrails?(): void;
  /** Exports state from wasm (measured as transfer time). */
  transfer(): Snapshot;
  /** Copies the snapshot onto three.js objects (measured as apply time). */
  apply(snapshot: Snapshot): void;
  /** Maps the keyboard sample to engine input (default: unchanged). */
  input?(sample: InputSample): InputSample;
  /** Object the follow/top cameras track. */
  /** The followed collider is excluded from camera sweeps. */
  cameraEntity?(): number;
  cameraTarget?(): CameraTarget | undefined;
  /** Entity id under a canvas pixel, 0 if none. */
  pick(clientX: number, clientY: number): number;
  /** Per-frame hook after rendering data was applied (HUD etc.). */
  frame?(dt: number): void;
  /** Update view-dependent render data after the final camera pose. */
  prepareView?(): void;
  hudMode?():string;
  /** Present if the scene can be recorded and rebuilt for replays. */
  replayMeta?(): ReplayMeta;
  dispose(): void;
}

export interface SceneDefinition {
  id: string;
  label: string;
  /** Camera mode selected when the scene loads. */
  preferredCamera?: CameraMode;
  create(ctx: SceneContext): Promise<DemoScene>;
}
