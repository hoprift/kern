export interface StructuralPart {
    id:string;mass:number;area:number;strength:number;supports:string[];integrity?:number
}
// Supports carry equal shares. Empty support lists are anchored foundations.
// SI units: kg, square metres and pascals.
export function resolveLoads(parts:StructuralPart[],gravity=9.81){
    const byId=new Map(parts.map(p=>[p.id,p]))
    if(!Number.isFinite(gravity)||gravity<=0||byId.size!==parts.length||parts.length>1024)throw Error('Structure')
    const seen=new Set<string>(),stack=new Set<string>(),order:StructuralPart[]=[]
    function visit(p:StructuralPart){
        if(seen.has(p.id))return
        if(stack.has(p.id)||!p.id||![p.mass,p.area,p.strength].every(v=>Number.isFinite(v)&&v>0)||
            new Set(p.supports).size!==p.supports.length||!((p.integrity??1)>=0&&(p.integrity??1)<=1))throw Error('Support graph')
        stack.add(p.id)
        for(const id of p.supports){
            const below=byId.get(id)
            if(!below)throw Error('Missing support')
            visit(below)
        }
        stack.delete(p.id)
        seen.add(p.id)
        order.push(p)
    }
    parts.forEach(visit)
    const broken=new Set<string>()
    const stress=new Map<string,number>()
    order.reverse()
    for(;;){
        const before=broken.size
        const force=new Map<string,number>()
        for(const p of order){
            if(broken.has(p.id))continue
            const load=p.mass*gravity+(force.get(p.id)??0)
            const supports=p.supports.filter(id=>!broken.has(id))
            stress.set(p.id,load/p.area)
            if(load>p.area*p.strength*(p.integrity??1)||p.supports.length&&!supports.length){
                broken.add(p.id)
                continue
            }
            for(const id of supports)force.set(id,(force.get(id)??0)+load/supports.length)
        }
        if(before===broken.size)return {failed:[...broken],stress:Object.fromEntries(stress)}
    }
}
export function hullForces(mass:number,volume:number,draft:number,depth:number,velocity:number,density=1000,drag=1){
    if(![mass,volume,draft,density].every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(velocity)||
        !Number.isFinite(depth)||!Number.isFinite(drag)||drag<0)throw Error('Hull')
    const immersion=Math.min(1,Math.max(0,depth/draft))
    const lift=density*volume*immersion*9.81
    const resistance=.5*density*volume/draft*immersion*drag*velocity*Math.abs(velocity)
    return {lift,resistance,acceleration:(lift-resistance-mass*9.81)/mass}
}
export interface VehicleCondition {engine:number;steering:number;chassis:number}
export function vehicleImpact(condition:VehicleCondition,mass:number,closingSpeed:number,side:'front'|'rear'|'left'|'right'){
    if(![condition.engine,condition.steering,condition.chassis].every(x=>x>=0&&x<=1)||
        !Number.isFinite(mass)||mass<=0||!Number.isFinite(closingSpeed)||closingSpeed<0||
        !['front','rear','left','right'].includes(side))throw Error('Impact')
    const damage=Math.max(0,closingSpeed**2-9)*mass/600000
    const lateral=side==='left'||side==='right'
    return {engine:Math.max(0,condition.engine-damage*(side==='front'?1:.2)),
        steering:Math.max(0,condition.steering-damage*(lateral?1:.3)),
        chassis:Math.max(0,condition.chassis-damage*.65)}
}
