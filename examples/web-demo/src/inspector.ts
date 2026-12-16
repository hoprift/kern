import type { WasmEngine } from '../../../packages/engine-runtime/src/engine-bridge.ts';

const DEG = 180 / Math.PI;
let lastKey = '';

/** Renders position/rotation/scale/velocity of one entity (UI rate, not per frame). */
export function renderInspector(target: HTMLElement, engine: WasmEngine, id: number): void {
  const info = id ? engine.entity_info(id) : new Float32Array();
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
    <dt>Velocity</dt><dd>${v3(10)}</dd>
    <dt>|v|</dt><dd>${speed.toFixed(2)} m/s</dd>
    <dt>Angular</dt><dd>${v3(13)}</dd>
    <dt>Collider</dt><dd>${collider(info)}</dd>
    <dt>Rolle</dt><dd>${role(info[18])}</dd>
  </dl>`;
}

function collider(info: ArrayLike<number>): string {
  const planar = (info[18] & 4) !== 0 ? ' · planar' : '';
  if (info[16] === 1) return `Kugel r=${f(info[17])}${planar}`;
  if (info[16] === 2) return `AABB ½=${f(info[17])}${planar}`;
  return '–';
}

function role(flags: number): string {
  const parts = [];
  if (flags & 1) parts.push('Fahrzeug');
  if (flags & 2) parts.push('Spieler');
  return parts.join(', ') || 'Objekt';
}

function f(v: number): string {
  return v.toFixed(2);
}
