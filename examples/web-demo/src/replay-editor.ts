import { editDuration, loadEdit, makeClips, saveEdit, type Clip } from '../../../packages/engine-runtime/src/replay-edit.ts';
import type { Highlight } from '../../../packages/engine-runtime/src/replay-highlights.ts';
import { button, el, selectInput } from './ui.ts';

export function replayEditor(play:(clip?:Highlight)=>void) {
  let clips:Clip[] = [];
  let queue:Clip[] = [];
  let rate = 60;
  let fingerprint = '';
  const rows = el('div',{id:'edit-rows'});
  const total = el('output',{id:'edit-total'});
  const status = el('output',{id:'edit-status'});
  const preview = button('▶ Vorschau',()=>{
    if (queue.length) return play();
    queue=clips.filter(c=>c.enabled);
    if (queue.length) play(queue[0]);
    render();
  });
  preview.id='edit-preview';
  const save = button('Speichern',()=>{
    const blob = new Blob([saveEdit(clips,fingerprint)],{type:'application/json'});
    const url = URL.createObjectURL(blob);
    el('a',{href:url,download:'kern-'+fingerprint.slice(0,8)+'.edit.json'}).click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  const input = el('input',{type:'file',accept:'.json',hidden:true});
  const load = button('Laden',()=>input.click());
  input.onchange=async()=>{
    const file = input.files?.[0];
    input.value='';
    if (!file) return;
    const source=clips;
    try {
      const text=await file.text();
      if (source!==clips || queue.length) return;
      clips=loadEdit(text,fingerprint,clips);
      render();
      status.textContent='Schnittliste geladen';
    } catch (error) {
      status.textContent=error instanceof SyntaxError ? 'Ungültige JSON-Datei' : (error as Error).message;
    }
  };
  const panel = el('details',{id:'replay-editor',hidden:true},
    el('summary',{},'Schnittliste · ',total),rows,
    el('div',{className:'edit-actions'},preview,save,load,input),status);
  const seconds = (value:number)=>value.toFixed(1).replace('.',',')+' s';
  function render() {
    const busy=queue.length>0;
    const duration=editDuration(clips,rate);
    total.textContent=seconds(duration);
    preview.disabled=!duration;
    preview.textContent=busy ? '■ Beenden' : '▶ Vorschau';
    save.disabled=load.disabled=busy || !fingerprint;
    status.textContent=busy ? 'Vorschau · Clip '+(clips.indexOf(queue[0])+1) : '';
    rows.replaceChildren();
    clips.forEach((clip,i)=>{
      const range=seconds(clip.start/rate)+' – '+seconds(clip.end/rate);
      const enabled=el('input',{type:'checkbox',checked:clip.enabled,disabled:busy});
      enabled.onchange=()=>{clip.enabled=enabled.checked; render();};
      const speed=selectInput([['1','1×'],['0.5','0,5×'],['0.25','0,25×']],String(clip.speed),
        value=>{clip.speed=Number(value); render();});
      speed.disabled=busy;
      speed.setAttribute('aria-label','Tempo für Clip '+(i+1));
      function move(j:number) {
        [clips[i],clips[j]]=[clips[j],clips[i]];
        render();
      }
      const up=button('↑',()=>move(i-1),'Clip nach oben');
      const down=button('↓',()=>move(i+1),'Clip nach unten');
      up.disabled=busy || i===0;
      down.disabled=busy || i===clips.length-1;
      rows.append(el('div',{className:clip===queue[0]?'playing':''},
        el('label',{title:range},enabled,range),speed,up,down));
    });
  }
  async function show(events:Highlight[],hz:number,bytes:Uint8Array) {
    if (!events.length) return;
    rate=hz;
    const source=clips=makeClips(events);
    panel.hidden=false;
    render();
    try {
      const hash=await crypto.subtle.digest('SHA-256',bytes.slice());
      if (source!==clips) return;
      fingerprint=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
      render();
    } catch {
      if (source===clips) status.textContent='Speichern und Laden benötigen HTTPS oder localhost.';
    }
  }
  return {
    panel,show,
    get current():Clip | undefined {return queue[0];},
    advance(){queue.shift(); render(); return queue[0];},
    cancel(){if (queue.length) {queue=[]; render();}},
    reset(){
      clips=[];
      queue=[];
      fingerprint='';
      panel.hidden=true;
      panel.open=false;
      rows.replaceChildren();
    },
  };
}
