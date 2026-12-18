import * as THREE from 'three';
import type { TrackLayout } from '../../../packages/engine-runtime/src/track.ts';
import { el, section } from './ui.ts';

// Diagnostic geometry for the synthetic test track only.
export function showCourse(track: TrackLayout, root: THREE.Group) {
  if (track.wheelCourse === 'split') {
    const width = track.halfExtent + track.spawn.x;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, 2 * track.halfExtent),
      new THREE.MeshStandardMaterial({ color: 0x426436 }));
    mesh.material.userData.kernFinish = 'grass';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(track.spawn.x - width / 2, .006, 0);
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  if (track.wheelCourse === 'ramp' && track.terrain) {
    const t = track.terrain;
    const geo = new THREE.PlaneGeometry(12, 13, 12, 13).rotateX(-Math.PI/2);
    const positions = geo.attributes.position;
    for (let i=0; i<positions.count; i++) {
      const x = track.spawn.x + positions.getX(i), z = 16.5 + positions.getZ(i);
      const k = Math.round((z-t.origin[1])/t.cell)*t.nx + Math.round((x-t.origin[0])/t.cell);
      positions.setXYZ(i, x, t.heights[k] + .006, z);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xc98a41 }));
    mesh.material.userData.kernFinish = 'asphalt';
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}

export function wheelPanel(settings: HTMLElement) {
  const table = el('table', { id: 'wheel-data' });
  table.innerHTML = '<thead><tr><th>Rad</th><th>Weg</th><th>Last</th><th>Haftung</th></tr></thead>';
  const rows = ['VL', 'VR', 'HL', 'HR'].map(name => {
    const row = table.createTBody().insertRow();
    row.insertCell().textContent = name;
    return [row.insertCell(), row.insertCell(), row.insertCell()];
  });
  const status = el('output', { id: 'wheel-status' });
  settings.append(section('Radaufhängung', status, table,
    el('small', { className: 'muted' }, 'Positiver Weg bedeutet Einfedern. Last in Prozent des Fahrzeuggewichts.')));
  return (data: Float32Array, tick: number) => {
    let count = 0;
    rows.forEach(([travel, load, grip], i) => {
      const k = 6 + 3*i;
      const weight = data[k+1];
      if (weight > 0) count++;
      travel.textContent = (1000*data[k]).toFixed(0) + ' mm';
      load.textContent = (100*weight).toFixed(1) + ' %';
      load.style.backgroundSize = Math.min(100, 200*weight) + '% 100%';
      grip.textContent = weight > 0 ? data[k+2].toFixed(2) : '–';
    });
    status.textContent = !tick ? 'Bereit' : (count ? count + '/4 belastet' : 'Flugphase') +
      ' · Nicken ' + (data[0]*180/Math.PI).toFixed(1) + '° · Rollen ' + (data[1]*180/Math.PI).toFixed(1) + '°';
  };
}
