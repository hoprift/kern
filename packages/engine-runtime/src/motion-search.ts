import {blendMotionLayers,solveLimbIK} from './motion-layers.ts'
type Point=[number,number,number]
type Pose=Parameters<typeof blendMotionLayers>[0]
// One full left/right stride per cycle. Swing feet advance while the support foot moves back.
export function strideTargets(phase:number,speed:number,cycleSeconds:number,stance=.24,lift=.14){
    if(![phase,speed,cycleSeconds,stance,lift].every(Number.isFinite)||cycleSeconds<=0||stance<0||lift<0)
        throw Error('Stride parameters')
    const reach=speed*cycleSeconds/4
    function foot(side:number):Point{
        const t=(phase-Math.floor(phase)+(side>0?.5:0))%1
        const swing=Math.max(0,2*t-1)
        const z=t<.5?reach*(1-4*t):reach*(2*swing*swing*(3-2*swing)-1)
        return [side*stance/2,Math.min(lift,Math.abs(reach))*Math.sin(Math.PI*swing),z]
    }
    return [foot(-1),foot(1)] as [Point,Point]
}
export interface MotionFrame {
    clip:string;frame:number;velocity:Point;future:Point;feet:[Point,Point];pose:Pose
}
export function matchMotion(frames:readonly MotionFrame[],query:Pick<MotionFrame,'velocity'|'future'|'feet'>,prior?:MotionFrame){
    const distance=(a:Point,b:Point)=>a.reduce((d,n,i)=>d+(n-b[i])**2,0)
    let best:MotionFrame|undefined,cost=Infinity
    for(const f of frames){
        const continuity=prior&&(prior.clip!==f.clip||prior.frame+1!==f.frame)?.1:0
        const score=distance(f.velocity,query.velocity)+2*distance(f.future,query.future)+continuity+
            distance(f.feet[0],query.feet[0])+distance(f.feet[1],query.feet[1])
        if(!Number.isFinite(score))throw Error('Motion features')
        if(score<cost){best=f;cost=score}
    }
    if(!best)throw Error('Empty motion database')
    return {frame:best,cost}
}
export function plantFoot(hip:Point,knee:Point,ankle:Point,pole:Point,rootY:number,ground:number,normal:Point,weight=1){
    const length=Math.hypot(...normal)
    if(!Number.isFinite(length)||length<1e-6||!Number.isFinite(ground)||!Number.isFinite(rootY))throw Error('Foot plane')
    const target:Point=[ankle[0],ground+.07+Math.max(0,ankle[1]-rootY-.07),ankle[2]]
    return {...solveLimbIK(hip,knee,ankle,target,pole,weight),normal:normal.map(n=>n/length) as Point}
}
// Physics and animation poses must be expressed in the same local bone frames.
export function transitionRagdoll(animation:Pose,physics:Pose,weight:number,falling:boolean,dt:number,duration=.3){
    if(![weight,dt,duration].every(Number.isFinite)||weight<0||weight>1||dt<0||duration<=0)throw Error('Transition')
    const next=Math.max(0,Math.min(1,weight+(falling?dt:-dt)/duration))
    return {weight:next,pose:blendMotionLayers(animation,[{pose:physics,weight:next*next*(3-2*next)}])}
}
