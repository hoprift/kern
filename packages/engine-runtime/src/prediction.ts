// A sequence acknowledges receipt of a control change. Only the server tick
// tells us which local physics steps the snapshot has already simulated.
export function predictionWindow<T>(capacity=48,replayLimit=24){
 const pending:T[]=[]
 let tick=0
 function reset(at=0){
  pending.length=0
  tick=at
 }
 function advance(input:T){
  if(pending.length>=capacity)return false
  pending.push(input)
  tick++
  return true
 }
 function reconcile(serverTick:number,predict:(sample:T)=>void){
  // Inputs are contiguous. Never relabel a recent turn as an earlier tick.
  const covered=serverTick-(tick-pending.length)
  if(covered<0)pending.length=0
  else pending.splice(0,covered)
  if(pending.length>replayLimit)pending.length=replayLimit
  for(const sample of pending)predict(sample)
  tick=serverTick+pending.length
 }
 return {get tick(){return tick},reset,advance,reconcile}
}

// Sequence acknowledgements are distinct from tick-based reconciliation.
export function acknowledgedInputs<T extends {seq:number}>(limit:number){
    const pending:T[]=[]
    let ack=-1
    return {
        get full(){return pending.length>=limit},
        reset(){pending.length=0;ack=-1},
        push(entry:T){
            if(pending.length>=limit||entry.seq<=(pending.at(-1)?.seq??ack))return false
            pending.push(entry)
            return true
        },
        acknowledge(id:number,sent:number){
            if(!Number.isSafeInteger(id)||id<0||id<=ack||id>sent)return false
            ack=id
            while(pending.length&&pending[0].seq<=ack)pending.shift()
            return true
        },
        replay(apply:(entry:T)=>void){for(const entry of pending)apply(entry)}
    }
}
