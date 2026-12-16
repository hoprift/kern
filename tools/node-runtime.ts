// Loads the wasm package in Node (built by `npm run build:wasm`).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRuntime, type EngineRuntime, type WasmModule } from '../packages/engine-runtime/src/engine-bridge.ts';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PKG = new URL('../crates/engine-wasm/pkg/', import.meta.url);

export async function loadNodeRuntime(): Promise<EngineRuntime> {
  let wasm: WasmModule;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    wasm = (await import(new URL('engine_wasm.js', PKG).href)) as WasmModule;
    bytes = new Uint8Array(await readFile(new URL("engine_wasm_bg.wasm", PKG)));
  } catch {
    throw new Error('crates/engine-wasm/pkg fehlt – zuerst `npm run build:wasm` in examples/web-demo ausführen');
  }
  return loadRuntime(wasm, bytes);
}
