interface Car {
    distance?:number;d?:number;x:number;v?:number;speed?:number;lift?:number;itemSeed?:number
    finish?:unknown;gone?:unknown;power?:{kind:number;left?:number}|null
    lateral?:number;slip?:number;notice?:number;message?:string
}
interface Options {
    kern:{raceStage:(stage:number,data:Float64Array)=>boolean;raceItems:(data:Float64Array)=>boolean}
    length:number;limits:(d:number,x:number)=>readonly number[]
    citySplit:(d:number)=>unknown;forked:(d:number)=>unknown
    rows:readonly number[];chances:readonly number[];names:readonly string[]
}
type Entry<C>={car:C;kind:number|null;slow:number;release:number}
type Shot<C>={serial:number;owner:Entry<C>;id:number;kind:number;back:boolean;d:number;x:number;speed:number;
    lift:number;age:number;dx:number;mask:number;height?:number;radius?:number}
const distance=(c:Car)=>c.distance??c.d!

// Offline inventory, projectile and hit packets. Preserve object identity for the renderer.
export function createRaceAction<C extends Car>({kern,length,limits,citySplit,forked,rows,chances,names}:Options,driver:C,bots:C[],humans=false){
    const speedKey=(i:number)=>i&&!humans?'speed':'v'
    const boxes=rows.flatMap(d=>[-5,0,5].map(x=>({d,x,ready:0})))
    const cars:Entry<C>[]=[driver,...bots].map(car=>({car,kind:null,slow:0,release:0}))
    const shots:Shot<C>[]=[]
    let serial=0
    const offset=10+16*cars.length
    const inventory=new Float64Array(offset+boxes.length*3)
    inventory.set([0,length,driver.itemSeed??42,cars.length,0,...chances])
    boxes.forEach((b,i)=>inventory.set([b.d,b.x,0],offset+i*3))
    let moves=new Float64Array(0),hits=new Float64Array(0)
    const manual=new Float64Array(26)
    function launch(owner=cars[0],back=false){
        const id=cars.indexOf(owner)
        if(id<0||owner.kind==null)return
        const c=owner.car
        manual.set([0,length,0,1,back?-1:1,...chances,distance(c),c.x,c.v??c.speed!,c.lift??0,0,owner.kind,0,0,-1,0])
        if(!kern.raceStage(4,manual))throw Error('Ungültiger Item-Einsatz')
        publish(owner,id,manual.subarray(10))
    }
    function publish(entry:Entry<C>,i:number,r:Float64Array){
        const c=entry.car
        entry.kind=r[5]<0?null:r[5]
        if(r[8]<0)c.power=null
        else{
            c.power??={kind:r[8]}
            c.power.left=r[9]
            entry.slow=r[6]
        }
        if(r[10]>=0)shots.push({serial:++serial,owner:entry,id:i,kind:r[10],back:!!r[11],d:r[0],x:r[1],speed:r[2],
            lift:r[3],age:0,dx:r[1]>0?-12:12,mask:0})
    }
    function step(dt:number){
        cars.forEach(({car:c,kind,slow,release},i)=>{
            inventory.set([distance(c),c.x,c.v??c.speed!,c.lift??0,+!!(c.finish||c.gone),kind??-1,slow,release,
                c.power?.kind??-1,c.power?.left??0,-1,0,c.lateral??0,c.slip??0,...limits(distance(c),c.x)],10+i*16)
        })
        if(dt!==1/120||!kern.raceStage(humans?15:4,inventory))throw Error('Ungültiger Item-Zustand')
        boxes.forEach((box,i)=>box.ready=inventory[offset+3*i+2])
        cars.forEach((entry,i)=>{
            const r=inventory.subarray(10+16*i,26+16*i),c=entry.car
            c[speedKey(i)]=r[2]
            entry.slow=r[6];entry.release=r[7]
            publish(entry,i,r)
            r[10]=-1
        })
        if(!shots.length)return
        if(moves.length!==shots.length*12){
            moves=new Float64Array(12*shots.length)
            hits=new Float64Array(2+16*cars.length+13*shots.length)
        }
        shots.forEach((s,i)=>moves.set([s.kind,s.d,s.x,s.speed,s.lift,s.age,+s.back,s.dx],12*i))
        if(!kern.raceItems(moves))throw Error('Ungültige Flugbahn')
        hits.set([cars.length,length]);hits.set(inventory.subarray(10,offset),2)
        const start=2+cars.length*16
        shots.forEach((s,i)=>{
            const m=moves.subarray(i*12,i*12+12)
            s.age=m[5]
            hits.set([m[0],m[1],m[2],m[8],m[9],m[5],m[7],...limits(m[1],m[2]),
                +!!(citySplit(m[1])||forked(m[1])),s.id,s.mask,0],start+13*i)
        })
        if(!kern.raceStage(humans?16:5,hits))throw Error('Ungültiger Treffer')
        cars.forEach((entry,i)=>{
            const c=entry.car,r=hits.subarray(2+i*16,18+i*16)
            if(r[10]<0)return
            c.x=r[1];c[speedKey(i)]=r[2];entry.slow=r[6]
            if(humans||!i){c.lateral=r[12];c.slip=r[13];c.notice=.85;c.message=names[r[10]]}
        })
        for(let i=shots.length-1;i>=0;i--){
            const s=shots[i],h=hits.subarray(start+13*i)
            if(h[12]){shots.splice(i,1);continue}
            s.d=h[1];s.x=h[2];s.height=h[3];s.radius=h[4];s.dx=h[6];s.mask=h[11]
        }
    }
    return {boxes,cars,shots,launch,step,get time(){return inventory[0]}}
}
