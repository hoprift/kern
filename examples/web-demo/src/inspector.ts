import type { WasmEngine } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { EVENT_STRIDE } from '../../../packages/engine-runtime/src/physics.ts';
import { ArrowHelper, Scene, Vector3 } from 'three';
import { byId } from './ui.ts';

const DEG = 180 / Math.PI;
let lastKey = '';

/** Renders position/rotation/scale/velocity of one entity (UI rate, not per frame). */
function renderInspector(target: HTMLElement, info: Float32Array, id: number): void {
  if (info.length === 0) {
    const key = id ? `gone-${id}` : 'none';
    if (key !== lastKey) {
      target.innerHTML = id ? `<p class="muted">Entity ${id} existiert nicht mehr.</p>` : '<p class="muted">Entity im Viewport anklicken.</p>';
      lastKey = key;
    }
    return;
  }
  lastKey = '';
  const v3 = (o: number) => `${f(info[o])}, ${f(info[o + 1])}, ${f(info[o + 2])}`;
  const [qx, qy, qz, qw] = [info[3], info[4], info[5], info[6]];
  const yaw = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qx * qx)) * DEG;
  const speed = Math.hypot(info[10], info[11], info[12]);
  target.innerHTML = `<dl>
    <dt>ID</dt><dd>${id}</dd>
    <dt>Position</dt><dd>${v3(0)}</dd>
    <dt>Rotation</dt><dd>${f(qx)}, ${f(qy)}, ${f(qz)}, ${f(qw)}</dd>
    <dt>Gierwinkel</dt><dd>${yaw.toFixed(1)}°</dd>
    <dt>Skalierung</dt><dd>${v3(7)}</dd>
    <dt>Tempo XYZ</dt><dd>${v3(10)}</dd>
    <dt>|v|</dt><dd>${speed.toFixed(2)} m/s</dd>
    <dt>Drehrate</dt><dd>${v3(13)}</dd>
    <dt>Collider</dt><dd>${collider(info)}</dd>
    <dt>Rolle</dt><dd>${role(info[18])}</dd>
  </dl>`;
}

function collider(info: ArrayLike<number>): string {
  const planar = (info[18] & 4) !== 0 ? ' · planar' : '';
  if (info[16] === 1) return `Kugel r=${f(info[17])}${planar}`;
  if (info[16] === 2) return `AABB ½=${f(info[17])}${planar}`;
  if (info[16] === 3) return `OBB ½max=${f(info[17])}${planar}`;
  return '–';
}

function role(flags: number): string {
  const parts = [];
  if (flags & 1) parts.push('Fahrzeug');
  if (flags & 2) parts.push('Spieler');
  if (flags & 8) parts.push('Dynamisch');
  if (flags & 16) parts.push('Trigger');
  if (flags & 32) parts.push('Figur');
  return parts.join(', ') || 'Objekt';
}

function f(v: number): string {
  return v.toFixed(2);
}

export function buildInspector(scene: Scene, memory: WebAssembly.Memory, select: (id: number) => void) {
  const search = byId<HTMLInputElement>('entity-search');
  const list = byId<HTMLSelectElement>('entity-list');
  const pin = byId<HTMLButtonElement>('pin-entity');
  const delta = byId('entity-delta');
  const move = new ArrowHelper(undefined, undefined, 1, 0x55deff);
  const contact = new ArrowHelper(undefined, undefined, 1, 0xffae38);
  scene.add(move, contact);
  const vector = new Vector3();
  let reference: { id: number; tick: number; info: Float32Array } | undefined;
  let previous = '';
  list.onchange = () => select(Number(list.value));

  function clear(keep = false) {
    move.visible = contact.visible = false;
    if (keep) return;
    reference = undefined;
    search.value = previous = delta.textContent = '';
    list.replaceChildren();
    pin.disabled = true;
    byId('entity-count').textContent = '';
    renderInspector(byId('inspector'), new Float32Array(), 0);
  }
  clear();

  function update(engine: WasmEngine, ids: Uint32Array, id: number, debug: boolean) {
    const matches: number[] = [];
    let total = 0;
    const filter = search.value.trim();
    for (const value of ids) {
      if (filter && !String(value).includes(filter)) continue;
      if (total++ < 100) matches.push(value);
    }
    if (id && !matches.includes(id)) matches.unshift(id);
    const key = id + ':' + matches.join(',');
    if (key !== previous) {
      list.replaceChildren(new Option('Auswählen', '0'), ...matches.map(n => new Option('ID ' + n, String(n))));
      list.value = String(id);
      previous = key;
    }
    byId('entity-count').textContent = total + ' Treffer' + (total > 100 ? ' · erste 100' : '') + ' · Tick ' + engine.tick;
    const info = id ? engine.entity_info(id) : new Float32Array();
    renderInspector(byId('inspector'), info, id);
    pin.disabled = !info.length;
    move.visible = contact.visible = false;
    delta.textContent = '';
    if (!info.length) return;
    const tick = engine.tick;
    pin.onclick = () => { reference = { id, tick, info }; };
    if (reference?.id === id) {
      const base = reference.info;
      const diff = (offset: number) => [0, 1, 2].map(i => f(info[offset+i] - base[offset+i])).join(', ');
      delta.textContent = 'Tick ' + reference.tick + ' → ' + tick + ' · Δ Position (' + diff(0) + ') m · Δ v (' + diff(10) + ') m/s';
    }
    if (!debug) return;
    move.position.fromArray(info);
    vector.fromArray(info, 10);
    if (vector.lengthSq() > 0.0001) {
      move.setLength(Math.min(5, 0.5 + vector.length() * 0.2));
      move.setDirection(vector.normalize());
      move.visible = true;
    }
    const count = engine.sync_events();
    const data = new Float32Array(memory.buffer, engine.events_ptr(), count * EVENT_STRIDE);
    for (let i = 0; i < data.length; i += EVENT_STRIDE) {
      if (data[i] !== 0 || (data[i+1] !== id && data[i+2] !== id)) continue;
      vector.fromArray(data, i+4).multiplyScalar(data[i+1] === id ? 1 : -1);
      if (!vector.lengthSq()) continue;
      contact.position.fromArray(info);
      if (info[16] === 1) contact.position.addScaledVector(vector, -info[17]);
      contact.setDirection(vector.normalize());
      contact.visible = true;
      break;
    }
  }
  return { clear, update };
}
