import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { planReplay, shotAt, type Shot } from '../../../packages/engine-runtime/src/replay-director.ts';
import type { CameraTarget, Viewport } from '@kern/renderer-three';
import { byId, button, el } from './ui.ts';
import { replayHighlights } from './highlights.ts';

const labels = { chase:'Verfolger', hood:'Motorhaube', track:'Strecke', drift:'Drift', jump:'Sprung' };
const auto = 'replay.director';

export function replayDirector(runtime:EngineRuntime, view:Viewport, camera:HTMLSelectElement) {
  const panel = el('div',{id:'replay-director',hidden:true});
  const status = el('output',{id:'director-shot'});
  const option = new Option('Kamera: Regie',auto);
  const toggle = button('Regie',()=>select(camera.value===auto ? 'vehicle.chase' : auto),
    'Automatische Kameraschnitte ein- oder ausschalten. V übernimmt die Kamera.');
  toggle.id = 'director-toggle';
  panel.append(toggle,status);
  byId('timeline').append(panel);
  const highlights = replayHighlights(clip=>playClip?.(clip));
  let playClip:Parameters<typeof replayHighlights>[0] | undefined;
  let request: AbortController | undefined;
  let shots: Shot[] = [];
  let manual = 'vehicle.chase';
  let last: Shot | undefined;
  let target: CameraTarget | undefined;

  function select(mode:string, subject=target) {
    camera.value = mode;
    const enabled = mode===auto;
    toggle.classList.toggle('active',enabled);
    toggle.setAttribute('aria-pressed',String(enabled));
    last = undefined;
    if (!enabled) {
      manual = mode;
      view.setCameraMode(mode,subject);
    }
    status.textContent = enabled ? 'Schnitte werden geplant …' : 'Manuell · V wechselt';
  }
  function close() {
    highlights.reset();
    request?.abort();
    request = undefined;
    shots = [];
    if (camera.value===auto) select(manual);
    target = last = undefined;
    option.remove();
    panel.hidden = true;
  }
  function start(bytes:Uint8Array,subject?:CameraTarget) {
    close();
    target = subject;
    manual = 'vehicle.chase';
    camera.add(option);
    panel.hidden = false;
    select(auto);
    request = new AbortController();
    const {signal} = request;
    void planReplay(runtime,bytes,signal,()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())),
      shot=>shots.push(shot),(events,length,rate)=>highlights.show(events,length,rate,bytes)).catch(e=>{
        if (signal.aborted) return;
        console.error(e);
        close();
        panel.hidden=false;
        toggle.disabled=true;
        status.textContent='Regie nicht verfügbar';
      });
    toggle.disabled=false;
  }
  return {
    close, start, select,
    highlights,
    onClip(handler:Parameters<typeof replayHighlights>[0]) { playClip=handler; },
    resume(subject?:CameraTarget) {
      target=subject;
      if (request) select(toggle.getAttribute('aria-pressed')==='true' ? auto : manual,subject);
    },
    shot(tick:number,subject?:CameraTarget) {
      if (!request || camera.value!==auto || !subject) return;
      target=subject;
      const shot = shotAt(shots,tick);
      if (shot && shot!==last) {
        last=shot;
        status.textContent = labels[shot.kind]+' · ab Tick '+shot.tick;
      }
      return shot;
    },
  };
}
