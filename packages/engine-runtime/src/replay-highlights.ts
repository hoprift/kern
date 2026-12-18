export interface Highlight {
  kind: 'jump' | 'drift';
  first: number;
  last: number;
  start: number;
  end: number;
}

/** Collect consecutive telemetry samples across shot boundaries. */
export function highlightCollector(rate:number, length:number) {
  const events:Highlight[] = [];
  const pad = Math.round(rate);
  return {
    sample(tick:number, air:boolean, drifting:boolean) {
      const kind = air ? 'jump' : drifting ? 'drift' : undefined;
      if (!kind) return;
      const previous = events.at(-1);
      const end = Math.min(length,tick+pad);
      if (previous?.kind===kind && tick-previous.last<=Math.round(rate*.35)) {
        previous.last=tick;
        previous.end=end;
      } else {
        events.push({kind,first:tick,last:tick,start:Math.max(0,tick-pad),end});
      }
    },
    events,
  };
}
