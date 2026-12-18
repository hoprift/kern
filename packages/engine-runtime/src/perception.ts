// Packed observer output. Views are valid only until the next WASM mutation.
export const FAN_POINTS=49;
export const ATTENTION=['calm','curious','alert'] as const;
export const NOISE=['none','step','vehicle','impact','break'] as const;

interface PerceptionRaw {
  sync_perception(debug:boolean):number;
  perception_ptr():number;
}

export function readPerception(raw:PerceptionRaw,memory:WebAssembly.Memory,debug=false) {
  const count=raw.sync_perception(debug);
  const stride=18+(debug?2*FAN_POINTS:0);
  const rows=new Float32Array(memory.buffer,raw.perception_ptr(),count*stride);
  return Array.from({length:count},(_,i)=>{
    const at=i*stride;
    return {
      id:rows[at],attention:ATTENTION[rows[at+1]],eye:rows.subarray(at+2,at+5),yaw:rows[at+5],
      target:rows[at+6],lastSeen:rows.subarray(at+7,at+10),sightSeconds:rows[at+10],
      noise:NOISE[rows[at+11]],origin:rows.subarray(at+12,at+15),soundSeconds:rows[at+15],
      radius:rows[at+16],range:rows[at+17],fan:rows.subarray(at+18,at+stride),
    };
  });
}
export type Perception=ReturnType<typeof readPerception>[number];
