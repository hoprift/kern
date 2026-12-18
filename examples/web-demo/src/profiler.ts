import { FrameProfile, type FrameSample } from '../../../packages/engine-runtime/src/profiler.ts';
import { byId } from './ui.ts';

export function buildProfiler(gl: WebGL2RenderingContext, context: () => object, jump: (tick: number) => boolean) {
  const panel = byId<HTMLDetailsElement>('profiler');
  const chart = byId<HTMLCanvasElement>('profile-chart');
  const ctx = chart.getContext('2d')!;
  const pause = byId('profile-pause');
  const save = byId<HTMLButtonElement>('profile-save');
  const profile = new FrameProfile();
  const pending = new Map<WebGLQuery, FrameSample>();
  let ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  let frozen = false;
  let skip = true;
  let visible: FrameSample[] = [];
  chart.onclick = event => {
    const rect = chart.getBoundingClientRect();
    const index = visible.length - Math.ceil((rect.right - event.clientX) * chart.width / rect.width / 2);
    const row = visible[index];
    if (!row) return;
    const linked = jump(row.tick);
    byId('profile-point').textContent = 'Tick ' + row.tick + ' · ' + row.frameMs.toFixed(2) + ' ms' +
      (linked ? '' : ' · Sprung nur im Replay');
  };

  function discard() {
    for (const q of pending.keys()) gl.deleteQuery(q);
    pending.clear();
    skip = true;
  }

  function refresh() {
    const report = profile.report();
    const { rows, frame, gpu, budgetMs } = report;
    visible = rows;
    const last = rows.at(-1);
    save.disabled = !last;
    const { width, height } = chart;
    ctx.clearRect(0, 0, width, height);
    const scale = height / Math.max(2 * budgetMs, frame.max);
    rows.forEach(({ frameMs }, i) => {
      ctx.fillStyle = frameMs > budgetMs ? '#ffb547' : '#5ad19a';
      ctx.fillRect(width - (rows.length - i) * 2, height - frameMs * scale, 2, frameMs * scale);
    });
    ctx.fillStyle = '#dfe3ea';
    ctx.fillRect(0, height - budgetMs * scale, width, 1);
    byId('profile-count').textContent = report.overBudget + ' von ' + rows.length + ' über 16,67 ms';
    const body = byId('profile-data');
    body.replaceChildren();
    for (const [label, stats] of [
      ['Bildabstand', frame], ['Simulation', report.simulation], ['Transfer', report.transfer],
      ['Anwendung', report.apply], ['Render CPU', report.render], ['GPU (' + gpu.n + ')', gpu],
    ] as const) {
      const row = document.createElement('tr');
      row.insertCell().textContent = label;
      for (const value of [stats.median, stats.p95, stats.p99]) {
        row.insertCell().textContent = stats.n ? value.toFixed(2) : '–';
      }
      body.append(row);
    }
    byId('profile-info').textContent = last
      ? last.calls + ' Draw Calls · ' + last.triangles + ' Dreiecke · WASM ' + (last.wasmBytes / 1048576).toFixed(1) + ' MiB'
      : 'Warte auf Bilder …';
  }

  function reset() {
    discard();
    profile.clear();
    visible = [];
    byId('profile-point').textContent = 'Balken im Replay anklicken, um zum Tick zu springen.';
    if (panel.open) refresh();
  }

  panel.ontoggle = () => {
    if (panel.open) {
      ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      refresh();
    } else discard();
  };
  document.addEventListener('visibilitychange', discard);
  pause.onclick = () => {
    frozen = !frozen;
    pause.textContent = frozen ? 'Fortsetzen' : 'Anhalten';
    discard();
    refresh();
  };
  byId('profile-clear').onclick = reset;
  save.onclick = () => {
    const data = { ...context(), browser: navigator.userAgent, ...profile.report() };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    link.download = 'kern-profil.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  function begin() {
    if (!panel.open || frozen || document.hidden) return false;
    if (skip) {
      skip = false;
      return false;
    }
    if (!ext || gl.isContextLost()) return null;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      discard();
      return null;
    }
    for (const [q, row] of pending) {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      row.gpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q);
      pending.delete(q);
    }
    if (pending.size >= 8) return null;
    const query = gl.createQuery();
    if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    return query;
  }

  function end(query: WebGLQuery | null, sample: FrameSample) {
    if (query && ext) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.set(query, sample);
    }
    profile.push(sample);
  }

  return { begin, end, reset, refresh: () => { if (panel.open && !frozen) refresh(); } };
}
