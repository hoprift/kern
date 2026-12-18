export const GUARD_TASK=['patrol','investigate','chase','assist','search','return'] as const;
interface PatrolRaw {patrol_len():number;sync_patrol(debug?:boolean):number;patrol_ptr():number}
export function readPatrol(raw:PatrolRaw,memory:WebAssembly.Memory,debug=false) {
  const count=raw.sync_patrol(debug);
  if (!count) return;
  const d=new Float32Array(memory.buffer,raw.patrol_ptr(),raw.patrol_len()).slice();
  let cursor=4+5*count;
  const take=(length:number)=>d.subarray(cursor,cursor+=length);
  const cells=debug?take(3*d[cursor++]):undefined;
  return {cells,x:d[0],z:d[1],detected:!!d[2],finished:!!d[3],guards:Array.from({length:count},(_,i)=>{
    const at=4+5*i;
    const navigation=debug?{plans:d[cursor++],recoveries:d[cursor++],partial:!!d[cursor++],path:take(2*d[cursor++])}:undefined;
    return {navigation,id:d[at],task:GUARD_TASK[d[at+1]],x:d[at+2],z:d[at+3],sender:d[at+4]};
  })};
}
export type PatrolState=NonNullable<ReturnType<typeof readPatrol>>;
