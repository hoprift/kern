import type {MissionPlan} from './mission-plan.ts'
import type {GameDefinition,GameObject} from './game-definition.ts'
import type {FormaMarker} from './forma/package.ts'

export function composeMission(g:GameDefinition,goals:FormaMarker[],p:MissionPlan,damage:number){
  if(goals.length<Math.max(p.pickups,p.guards,p.gates))throw Error('Zu wenige Forma-Ziele für diesen Spielplan')
  g.presentation=p.presentation
  if(p.kit)g.kit=p.kit
  if(p.gates){
    if(p.kit?.mode==='trial')g.objective='Durchlaufe '+p.gates+' Tore vor Ablauf der Zeit. Shift sprintet.'+(p.kit.doubleJump?' Leertaste springt zweimal.':'')
    return
  }
  const exit=goals.length-1
  const objects:GameObject[]=g.objects.slice(0,p.pickups).map((o,i)=>({
    ...o,kind:'pickup',trigger:{on:'use',grant:1,points:25,requires:p.ordered&&i?['goal-'+i]:[]}
  }))
  const finish={...g.objects[exit],kind:'finish' as const}
  if(p.pickups||!p.clear)objects.push({...finish,id:'deliver',trigger:{on:'use',cost:p.pickups,points:150,end:'win'}})
  if(p.either||p.clear&&!p.pickups)objects.push({...finish,id:'assault',trigger:{on:'use',minScore:p.guards*300,points:100,end:'win'}})
  g.objects=objects
  g.resource=p.resource
  if(p.guards){
    const point=(m:FormaMarker):[number,number]=>[m.position[0],m.position[2]]
    g.combat={weapon:{range:8,damage:25,cooldownMs:360},clear:p.clear,enemies:goals.slice(0,p.guards).map((m,i)=>{
      const next=p.hold?undefined:goals[i+1]
      return {id:'guard-'+(i+1),spawnMarker:m.id,spawn:point(m),patrolMarker:next?.id,patrol:next?point(next):undefined,
        health:75,windupMs:(p.difficulty==='hard'?700:950)-p.aggression*175,range:p.kit?(i%2?6.5:1.9):3,damage,cooldownMs:1100,reward:300,speed:(p.hold?(i%2?4.8:6):p.difficulty==='easy'?1.7:2.2)*(1+p.aggression*.2),sight:13+p.aggression*3}
    })}
  }
  if(p.hold&&g.combat&&p.kit){
    g.combat.weapon={range:11,damage:50,cooldownMs:300}
    g.combat.clear=true
    g.objective=p.kit.mode==='survival'?'Überlebe bis zum Ablauf der Zeit.':
      (p.kit.mode==='defense'?'Verteidige den Startpunkt für ':'Besiege alle Wachen in ')+p.kit.waves+' Wellen.'
    return
  }
  const collect=p.pickups?'Sammle '+p.pickups+' '+p.resource+' mit E':''
  const fight=p.kit?.mode==='stealth'?'Bleibe unentdeckt und schleiche mit C':p.either?'besiege alle Wachen':p.clear?'Besiege alle Wachen':p.guards?'Weiche den Wachen aus':''
  g.objective=[collect,fight].filter(Boolean).join(p.either?' oder ':'. ')+'. Am Ausgang E drücken.'
}
