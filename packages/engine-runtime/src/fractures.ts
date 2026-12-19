import type { PhysicsRaw, Sandbox } from './physics.ts';

/** Read all replacements since the previous frame, even after several fixed steps. */
export function syncFractures(raw:PhysicsRaw,memory:WebAssembly.Memory,sandbox:Sandbox,seen:number) {
  const count=raw.sync_breaks(seen);
  if (!count) return;
  const rows=new Float32Array(memory.buffer,raw.breaks_ptr(),11*count);
  const changes=[];
  for(let offset=0;offset<rows.length;offset+=11) {
    const [id,tick,impulse]=rows.subarray(offset,offset+3);
    const index=sandbox.entities.findIndex(e=>e.id===id);
    const source=sandbox.entities[index];
    if (!source?.material || source.fragment) throw Error('Unexpected fracture source');
    const parts=Array.from(rows.subarray(offset+3,offset+11),piece=>({
      ...source,id:piece,mass:source.mass!/8,size:source.size*.48,fragment:true,
    }));
    sandbox.entities.splice(index,1,...parts);
    changes.push({id,tick,impulse,material:source.material,parts});
  }
  return changes;
}
