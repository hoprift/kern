import type {EngineRuntime} from './engine-bridge.ts'

export const teamModes=['flag','hill','hide','ball','coop'] as const
export interface MatchRules{
  mode:typeof teamModes[number]
  limit:number
  target:number
  teamA:number
  teamB:number
}
export type Contacts=Partial<Record<'homeA'|'homeB'|'hill'|'tagged'|'inactive'|'interact'|'goal',number>>
const fields=['homeA','homeB','hill','tagged','inactive','interact','goal'] as const
const valid=(n:number,max:number)=>Number.isInteger(n)&&n>=0&&n<=max

// Only feed contacts computed by the authority. Snapshots are for trusted host recovery.
export function teamMatch(rt:EngineRuntime,rules:MatchRules,restore?:Uint32Array){
  const {mode,limit,target,teamA,teamB}=rules
  const index=teamModes.indexOf(mode)
  if(index<0||!valid(limit,0xffffffff)||!limit||!valid(target,0xffffffff)||!target||
    !valid(teamA,65535)||!teamA||!valid(teamB,65535)||(!teamB&&mode!=='coop')||(teamA&teamB))
    throw Error('Ungültige Teamregeln')
  const state=new Uint32Array(14),packet=new Uint32Array(7)
  state.set([index,limit,target,teamA,teamB])
  if(restore){
    if(!(restore instanceof Uint32Array)||restore.length!==14||state.subarray(0,5).some((n,i)=>restore[i]!==n)||
      restore[5]>limit||restore[8]>3||!restore[8]&&!rt.wasm.team_tick(restore.slice(),packet))
      throw Error('Ungültiger Spielstand')
    state.set(restore)
  }
  function status(){
    return {tick:state[5],a:state[6],b:state[7],outcome:['running','a','b','draw'][state[8]],
      flagA:state[9],flagB:state[10],found:state[11],shared:state[13]}
  }
  return {status,snapshot:()=>state.slice(),step(contacts:Contacts,tick=state[5]+1){
    if(tick!==state[5]+1||Object.keys(contacts).some(k=>!fields.some(f=>f===k)))throw Error('Ungültiger Spielzug')
    for(let i=0;i<fields.length;i++){
      const n=contacts[fields[i]]??0
      if(!valid(n,65535))throw Error('Ungültige Kontakte')
      packet[i]=n
    }
    if(!rt.wasm.team_tick(state,packet))throw Error('Runde beendet oder ungültiger Kontakt')
    return status()
  }}
}
