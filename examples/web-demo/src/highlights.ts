import type { Highlight } from '../../../packages/engine-runtime/src/replay-highlights.ts';
import { button, byId, el, selectInput } from './ui.ts';
import { replayEditor } from './replay-editor.ts';

export function replayHighlights(play:(clip?:Highlight)=>void) {
  const editor = replayEditor(play);
  const markers = el('div',{id:'highlight-markers',hidden:true});
  byId('tick-range').after(markers);
  const list = el('div',{id:'highlight-list'});
  const loop = el('input',{type:'checkbox',id:'highlight-loop'});
  let speed = 1;
  let active:Highlight | undefined;
  const tempo = selectInput([['1','1×'],['0.5','0,5×'],['0.25','0,25×']],'1',v=>speed=Number(v));
  tempo.id='highlight-speed';
  const panel = el('div',{id:'highlights',hidden:true},
    el('div',{},el('label',{},'Tempo ',tempo),el('label',{},loop,' Schleife')),list,editor.panel);
  byId('timeline').append(panel);

  function select(clip?:Highlight) {
    if (clip!==editor.current) editor.cancel();
    tempo.disabled=!!editor.current;
    loop.disabled=tempo.disabled || !markers.childElementCount;
    active=clip;
    for (const item of list.querySelectorAll('button')) {
      item.setAttribute('aria-pressed',String(item.dataset.tick===String(clip?.first)));
    }
  }
  function show(events:Highlight[],length:number,rate:number,bytes:Uint8Array) {
    void editor.show(events,rate,bytes);
    panel.hidden=false;
    markers.hidden=!events.length;
    loop.disabled=!events.length;
    if (!events.length) list.textContent='Keine Sprünge oder Drifts erkannt';
    const seconds = (tick:number)=>(tick/rate).toFixed(1).replace('.',',');
    for (const clip of events) {
      const name = clip.kind==='jump' ? 'Sprung' : 'Drift';
      const text = name+' · '+seconds(clip.first)+' s';
      const title = text+' · Ausschnitt von Tick '+clip.start+' bis '+clip.end;
      const item = button(text,()=>play(clip),title);
      item.dataset.tick=String(clip.first);
      item.dataset.start=String(clip.start);
      item.dataset.end=String(clip.end);
      const mark = button('',()=>play(clip),title);
      mark.setAttribute('aria-label',title);
      mark.className=clip.kind;
      mark.style.left=100*clip.first/length+'%';
      mark.style.width=100*(clip.last-clip.first)/length+'%';
      markers.append(mark);
      list.append(item);
    }
  }
  function reset() {
    editor.reset();
    tempo.disabled=false;
    active=undefined;
    speed=1;
    tempo.value='1';
    loop.checked=false;
    panel.hidden=markers.hidden=true;
    markers.replaceChildren();
    list.replaceChildren();
  }
  return {show,reset,select,get active(){return active;},get speed(){return editor.current?.speed ?? speed;},
    next(){return editor.current ? editor.advance() : loop.checked ? active : undefined;}};
}
