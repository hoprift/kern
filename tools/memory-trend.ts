// Compare equivalent scene checkpoints after warm-up, never unrelated scenes.
const tolerances={
  heap:1048576, wasm:0, geometries:0, textures:0, programs:0, materials:0,
  nodes:32, listeners:0,
};
type Metric=keyof typeof tolerances;
type Sample=Record<Metric,number>&{kind:'switch'|'reset';i:number};

export function memoryTrend(samples:Sample[]){
  const rows=[];
  for(const kind of ['switch','reset'] as const){
    const group=samples.filter(s=>s.kind===kind);
    if(group.length<7||group.some((s,i)=>s.i!==i))throw Error('Missing checkpoint: '+kind);
    for(const key of Object.keys(tolerances) as Metric[]){
      const values=group.map(s=>s[key]);
      if(values.some(v=>!Number.isSafeInteger(v)||v<0))throw Error('Invalid counter: '+key);
      const median=(v:number[])=>v.sort((a,b)=>a-b)[1];
      const start=median(values.slice(0,3)),end=median(values.slice(-3));
      const limit=tolerances[key];
      rows.push({kind,key,start,end,peak:Math.max(...values),delta:end-start,limit,warn:end-start>limit});
    }
  }
  return rows;
}
