import type { Highlight } from './replay-highlights.ts';

export interface Clip extends Highlight {
  enabled:boolean;
  speed:number;
}

export function makeClips(events:readonly Highlight[]):Clip[] {
  const clips:Clip[] = [];
  for (const event of [...events].sort((a,b)=>a.start-b.start)) {
    const previous = clips.at(-1);
    if (previous && previous.end>=event.start) {
      previous.end=Math.max(previous.end,event.end);
      previous.last=Math.max(previous.last,event.last);
    } else clips.push({...event,enabled:true,speed:1});
  }
  return clips;
}

export function editDuration(clips:readonly Clip[],rate:number) {
  return clips.reduce((sum,c)=>sum+(c.enabled ? (c.end-c.start)/c.speed : 0),0)/rate;
}

export function saveEdit(clips:readonly Clip[],replay:string) {
  return JSON.stringify({format:'kern-edit',version:1,replay,
    clips:clips.map(({start,end,enabled,speed})=>({start,end,enabled,speed}))},null,2);
}

// Only accept permutations of the clips detected in this recording.
export function loadEdit(text:string,replay:string,source:readonly Clip[]):Clip[] {
  const data = JSON.parse(text);
  if (data?.format!=='kern-edit' || data.version!==1 || !Array.isArray(data.clips))
    throw Error('Unbekannte Schnittliste');
  if (data.replay!==replay) throw Error('Die Schnittliste gehört zu einer anderen Aufnahme.');
  const available = new Map(source.map(c=>[c.start,c]));
  if (data.clips.length!==source.length) throw Error('Clip-Anzahl stimmt nicht überein.');
  return data.clips.map((entry:Partial<Clip>)=>{
    const clip = entry && available.get(entry.start!);
    if (!clip || clip.end!==entry.end || typeof entry.enabled!=='boolean' ||
        typeof entry.speed!=='number' || ![1,.5,.25].includes(entry.speed))
      throw Error('Ungültiger oder doppelter Clip.');
    available.delete(clip.start);
    return {...clip,enabled:entry.enabled,speed:entry.speed};
  });
}
