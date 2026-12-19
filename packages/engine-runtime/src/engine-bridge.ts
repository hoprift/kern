// Renderer-free TypeScript wrapper around the Rust engine (engine-wasm).
// Runs in the browser and in Node (erasable TS only, `.ts` imports).
import type * as Wasm from '@engine-wasm';

export type WasmModule = typeof Wasm;
export type WasmEngine = Wasm.WasmEngine;

export const KERN_ABI = 1;

/** A loaded wasm module plus its linear memory. */
export interface EngineRuntime {
  wasm: WasmModule;
  memory: WebAssembly.Memory;
}

/**
 * Instantiates the wasm module. In the browser call it without `source`
 * (the module fetches its `.wasm` next to itself); in Node pass the bytes.
 */
export async function loadRuntime(wasm: WasmModule, source?: BufferSource): Promise<EngineRuntime> {
  const out = await wasm.default(source ? { module_or_path: source } : undefined);
  if (wasm.kern_abi?.() !== KERN_ABI || wasm.transform_stride?.() !== TRANSFORM_STRIDE ||
      typeof wasm.team_tick !== 'function' || typeof wasm.WasmEngine?.prototype?.configure_grip !== 'function' ||
      typeof wasm.duel_tick !== 'function' || typeof wasm.traffic !== 'function' ||
      typeof wasm.WasmEngine?.prototype?.configure_npcs !== 'function' ||
      typeof wasm.WasmEngine?.prototype?.npc_state !== 'function' ||
      typeof wasm.WasmEngine?.prototype?.configure_program !== 'function' ||
      typeof wasm.WasmEngine?.prototype?.story_state !== 'function' ||
      typeof wasm.WasmEngine?.prototype?.configure_conditions !== 'function' ||
      typeof wasm.WasmEngine?.prototype?.move_platform !== 'function' ||
      typeof wasm.shot_batch !== 'function' || typeof wasm.road_tick !== 'function' || typeof wasm.road_events !== 'function' || typeof wasm.road_pairs !== 'function' || typeof wasm.WasmEngine?.prototype?.set_motion_options !== 'function' ||
      typeof wasm.WasmEngine?.prototype?.apply_loads !== 'function')
    throw Error('Incompatible Kern WASM module. Rebuild the runtime and WASM together.');
  return { wasm, memory: out.memory };
}

/** Batched view of all entities after one sync. */
export interface Snapshot {
  count: number;
  /** Entity ids, `count` entries, same order as `data`. */
  ids: Uint32Array;
  /** `count * stride` floats. */
  data: Float32Array;
  stride: number;
}

export const TRANSFORM_STRIDE = 10; // px py pz | qx qy qz qw | sx sy sz
export const MATRIX_STRIDE = 16; // column-major 4x4

export const ACTION_HANDBRAKE = 1;

/**
 * The typed arrays returned by `sync*` are views into wasm memory – no
 * copy. They are only valid until the next call into the engine, because
 * buffers may move and `memory.buffer` is replaced when memory grows.
 */
export class EngineBridge {
  readonly raw: WasmEngine;
  private readonly memory: WebAssembly.Memory;

  constructor(runtime: EngineRuntime, arenaHalfExtent: number, tickRate = 60) {
    this.memory = runtime.memory;
    this.raw = new runtime.wasm.WasmEngine(arenaHalfExtent, tickRate);
    if (runtime.wasm.transform_stride() !== TRANSFORM_STRIDE) {
      throw new Error('engine-wasm transform layout changed; rebuild the runtime');
    }
  }

  vehicleStatus(id:number){
    if(!this.raw.vehicle_telemetry(id))return null
    const t=new Float32Array(this.memory.buffer,this.raw.telemetry_ptr(),9)
    return {speed:t[0],forward:t[1],lateral:t[2],steer:t[3],yaw:t[4],yawRate:t[5],drifting:!!t[6],x:t[7],z:t[8]}
  }

  /** Interpolated transforms, stride 10. */
  syncTransforms(): Snapshot {
    const count = this.raw.sync();
    return this.view(count, TRANSFORM_STRIDE);
  }

  /** 4x4 matrices, stride 16. Use current for fixed-tick diagnostics. */
  syncMatrices(current=false): Snapshot {
    const count = current ? this.raw.sync_current_matrices() : this.raw.sync_matrices();
    return this.view(count, MATRIX_STRIDE);
  }

  /** Releases the wasm-side memory of this engine. */
  dispose(): void {
    this.raw.free();
  }

  private view(count: number, stride: number): Snapshot {
    const buffer = this.memory.buffer;
    return {
      count,
      stride,
      ids: new Uint32Array(buffer, this.raw.ids_ptr(), count),
      data: new Float32Array(buffer, this.raw.buffer_ptr(), count * stride),
    };
  }
}
