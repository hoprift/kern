export const GUARD_TASK=['patrol','investigate','chase','assist','search','return'] as const;
interface PatrolRaw {sync_patrol():number;patrol_ptr():number}
export function readPatrol(raw:PatrolRaw,memory:WebAssembly.Memory) {
  const count=raw.sync_patrol();
  if (!count) return;
  const d=new Float32Array(memory.buffer,raw.patrol_ptr(),4+5*count);
  return {x:d[0],z:d[1],detected:!!d[2],finished:!!d[3],guards:Array.from({length:count},(_,i)=>{
    const at=4+5*i;
    return {id:d[at],task:GUARD_TASK[d[at+1]],x:d[at+2],z:d[at+3],sender:d[at+4]};
  })};
}
export type PatrolState=NonNullable<ReturnType<typeof readPatrol>>;
