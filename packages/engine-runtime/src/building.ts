/** Discrete placement rules. The game supplies its Forma dimensions and roles. */
type Location = {x:number, y:number, z:number}
type Piece = Location & {type:string, yaw:number, chest?:readonly unknown[]}
type Site<T extends Piece> = {player:Location, buildings:readonly T[]}
type Role = (type:string)=>boolean
export interface BuildingRules {
    dimensions:Record<string,readonly [number,number,number]>
    edge:Role
    base:Role
    boundary:Role
    aquatic:Role
    floor:string
    foundation:string
    door:string
    frame:string
    roof:string
    interactive:readonly string[]
    tile:number
    grid:number
    reach?:number
}
export function buildingBox(x:number,y:number,z:number,yaw:number) {
    const c=Math.cos(yaw),s=Math.sin(yaw)
    return (w:number,h:number,d:number,dx=0,dy=0,dz=0)=>({
        x:x+c*dx+s*dz, y:y+dy+h/2, z:z-s*dx+c*dz,
        hx:w/2,hy:h/2,hz:d/2,yaw
    })
}
export function createBuildingTools(rules:BuildingRules){
    const {dimensions,edge,base,boundary,aquatic,floor,foundation,door,frame,roof,interactive,tile,grid,reach=3.2}=rules
    const positive=(n:number)=>Number.isFinite(n)&&n>0
    if(![tile,grid,reach].every(positive)||Object.values(dimensions).some(d=>d.length!==3||!d.every(positive)))
        throw Error('Invalid building dimensions')
    const half=tile/2
    const snap=(n:number,size:number,offset=0)=>Math.round((n-offset)/size)*size+offset
    const side=(yaw:number)=>Math.abs(Math.sin(yaw))>.5
    function socket(type:string,x:number,z:number,yaw:number){
        const border=edge(type)||type===door||boundary(type)
        const step=border||base(type)||type===roof?tile:grid
        return {x:snap(x,step,border&&side(yaw)?half:0),z:snap(z,step,border&&!side(yaw)?half:0)}
    }
    function borders(a:{x:number,z:number},b:{x:number,z:number},yaw:number){
        const dx=Math.abs(a.x-b.x),dz=Math.abs(a.z-b.z)
        return side(yaw)?dz===0&&dx===half:dx===0&&dz===half
    }
    function footprint(type:string,yaw:number){
        if(!Object.hasOwn(dimensions,type))throw Error('Unknown building')
        const [w,h,d]=dimensions[type]
        return side(yaw)?{hx:d/2,hz:w/2,h}:{hx:w/2,hz:d/2,h}
    }
    function supports(b:Piece,item:Piece){
        const aligned=b.x===item.x&&b.z===item.z
        if(item.type===door)return b.type===frame&&aligned&&Math.abs(Math.sin(b.yaw-item.yaw))<.01
        if(item.type===roof)return edge(b.type)&&borders(item,b,b.yaw)
        if(!base(b.type)||item.type===foundation||aquatic(item.type))return false
        if(edge(item.type))return borders(b,item,item.yaw)
        if(item.type===floor)return b.type===foundation&&aligned
        const {hx,hz}=footprint(item.type,item.yaw)
        return Math.abs(b.x-item.x)+hx<=half&&Math.abs(b.z-item.z)+hz<=half
    }
    const surface=(b:Piece,item:Piece)=>item.type===door?b.y:b.y+dimensions[b.type][1]
    function occupied(item:Piece,other:Piece){
        if(item.type===door&&supports(other,item))return false
        const a=footprint(item.type,item.yaw),b=footprint(other.type,other.yaw)
        if(item.y>=other.y+b.h-.01||other.y>=item.y+a.h-.01)return false
        const margin=boundary(item.type)&&boundary(other.type)?.13:edge(item.type)&&edge(other.type)?.1:.01
        return Math.abs(item.x-other.x)<a.hx+b.hx-margin&&Math.abs(item.z-other.z)<a.hz+b.hz-margin
    }
    function distance({player:p}:{player:Location},b:Piece){
        const {hx,hz}=footprint(b.type,b.yaw)
        return Math.hypot(Math.max(0,Math.abs(p.x-b.x)-hx),Math.max(0,Math.abs(p.z-b.z)-hz),p.y-b.y)
    }
    function carrying(state:Site<Piece>,b:Piece){
        return state.buildings.some(other=>supports(b,other)&&Math.abs(surface(b,other)-other.y)<.01)
    }
    function select<T extends Piece>(state:Site<T>,rank:(b:T,d:number)=>number){
        let best:T|undefined, score=Infinity
        for(const b of state.buildings){
            const d=distance(state,b)
            if(d>reach)continue
            const priority=rank(b,d)
            if(priority<score){ best=b; score=priority }
        }
        return best
    }
    function nearby<T extends Piece>(state:Site<T>){
        return select(state,(b,d)=>d+(interactive.includes(b.type)?0:4))
    }
    function salvageTarget<T extends Piece>(state:Site<T>,heading:number){
        return select(state,b=>{
            if(carrying(state,b))return Infinity
            const dx=state.player.x-b.x-1.7*Math.sin(heading)
            const dz=state.player.z-b.z-1.7*Math.cos(heading)
            return Math.hypot(dx,dz)+(b.chest?.some(Boolean)?5:0)
        })
    }
    return {snap,socket,footprint,borders,occupied,supports,surface,distance,nearby,carrying,salvageTarget}
}
