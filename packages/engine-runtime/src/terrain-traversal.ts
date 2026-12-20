import type {WasmEngine} from './engine-bridge.ts'

type Vec = {x:number,y:number,z:number}
interface Terrain {height(x:number,z:number):number,bounds?:{min:number,max:number}}
interface Box extends Vec {hx:number,hy:number,hz:number,yaw:number,treeId?:string,bush?:boolean}
interface Waterways {
  sea:number
  flood?:number
  lakes?:{level:number,points:number[][]}[]
  rivers?:number[][][]
}
const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(x,max))

// Project onto the nearest Forma river segment. Width and altitude vary along each reach.
export function waterChannel(w:Waterways,x:number,z:number) {
  for(const {level,points} of w.lakes??[]){
    let inside=false
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[i],b=points[j]
      if((a[1]>z)!==(b[1]>z)&&x<a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside
    }
    if(inside)return {surface:level,flowX:0,flowZ:0}
  }
  const flood=w.flood??0
  let nearest = Infinity
  let result: {surface:number;flowX:number;flowZ:number}|undefined
  for (const river of w.rivers??[]) for(let i=1;i<river.length;i++) {
    const [ax,ay,az,width]=river[i-1], [bx,by,bz,endWidth]=river[i]
    const dx=bx-ax, dz=bz-az, len=Math.hypot(dx,dz)
    if (!len) continue
    const t=clamp(((x-ax)*dx+(z-az)*dz)/(len*len),0,1)
    const distance=Math.hypot(x-ax-t*dx,z-az-t*dz)
    if (distance>=(width+t*(endWidth-width))*(.5+.2*flood) || distance>=nearest) continue
    nearest=distance
    result={surface:Math.max(w.sea,ay+(by-ay)*t-.35+.65*flood),flowX:dx/len,flowZ:dz/len}
  }
  return result
}


interface Exertion {
  climbing:boolean, rise:number, grounded:boolean, running:boolean,
  swimming:boolean, heavy:boolean, flags:number, dt:number, recovering:boolean
}

/** Use one instance per WASM world. Bounds and height samples are in metres. */
export function createTerrainTraversal<B extends Box,S extends {player:Vec}>(
  raw:WasmEngine,world:Terrain & {colliders:readonly B[]},land:ArrayLike<number>,climb:ArrayLike<number>,
  options:{hidden?:(box:B,state:S)=>boolean, stream?:(box:B)=>boolean}={}
){
  type Plant={box:B,handle:number}
  function forest(statics:number[]){
    const cells = new Map<number, Plant[]>()
    const vegetation = new Set<number>()
    const cell = (x:number) => Math.floor(x/16)
    let active: Plant[] = [], sector = NaN
    for (const b of world.colliders) {
      if (!(options.stream?.(b)??(b.treeId||b.bush))) {
        statics.push(b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw)
        continue
      }
      const key = cell(b.x)*65536 + cell(b.z)
      if (!cells.has(key)) cells.set(key,[])
      cells.get(key)!.push({box:b,handle:0})
    }
    function remove(plant: Plant) {
      if (!plant.handle) return
      raw.remove_static(plant.handle)
      vegetation.delete(plant.handle)
      plant.handle = 0
    }
    function sync(s: S) {
      const p = s.player, key = cell(p.x)*65536 + cell(p.z)
      if (sector !== key) {
        sector = key
        const next: Plant[] = []
        for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
          const group = cells.get(key+i*65536+j)
          if (group) next.push(...group)
        }
        const retained = new Set(next)
        for (const entry of active) if (!retained.has(entry)) remove(entry)
        active = next
      }
      let checkSpawn = false
      for (const entry of active) {
        if (options.hidden?.(entry.box,s)) {
          remove(entry)
        } else if (!entry.handle) {
          const b = entry.box
          entry.handle = raw.add_static_box(b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw)
          if (!entry.handle) throw Error('Failed to load vegetation. '+raw.last_error)
          vegetation.add(entry.handle)
          if (Math.hypot(b.x-p.x,b.z-p.z) < b.hx+b.hz+land[0]) checkSpawn = true
        }
      }
      return checkSpawn
    }
    return {sync,vegetation}
  }
  const {min,max}=world.bounds??{min:-200,max:200}
  const width=max-min+1, extent=(max-min)/2, centre=min+extent
  if (!Number.isSafeInteger(width)||width<2||width>4096)throw Error("Invalid terrain extent")
  const heights = new Float32Array(width * width)
  for (let z = min, i = 0; z <= max; z++) {
    for (let x = min; x <= max; x++) heights[i++] = world.height(x, z)
  }
  const statics: number[] = []
  const plants = forest(statics)
  for (const edge of [min,max]) {
    statics.push(edge,0,centre,.2,125,extent,0, centre,0,edge,extent,125,.2,0)
  }
  if (!raw.set_terrain(width,width,1,min,min,heights,new Uint8Array(0))
    || raw.add_static_boxes(Float32Array.from(statics)) !== statics.length / 7) {
    const error = raw.last_error
    throw Error('Invalid terrain collision data. ' + error)
  }
  const waterSupport=(depth:number)=>raw.add_static_box(centre,depth-.5,centre,extent+1,.5,extent+1,0)
  // Only test clearance on spawn, hand-off or nearby regrowth, never in the normal tick.
  function clearAt(x: number,y: number,z: number) {
    const r = land[0]
    for (let i=0;i<=4;i++) {
      const mid = y+r+.02 + i*(land[1]-2*r-.04)/4
      if (raw.query_sphere(x,mid,z,r,1).length) return false
    }
    return true
  }

  function recover(p:Vec & {speed:number},swimDepth:number) {
    if (clearAt(p.x,Math.max(swimDepth,p.y),p.z)) return false
    for (let ring=1;ring<=16;ring++) for (let i=0;i<12;i++) {
      const x = p.x + ring*.5*Math.cos(i*Math.PI/6)
      const z = p.z + ring*.5*Math.sin(i*Math.PI/6)
      if (Math.min(x,z) < min+1 || Math.max(x,z) > max-1) continue
      const ground = Math.max(swimDepth,world.height(x,z))
      const y = p.y-ground > 2 ? p.y : ground
      if (!Number.isFinite(y) || Math.abs(y-p.y)>2 || !clearAt(x,y,z)) continue
      Object.assign(p,{x,y,z,speed:0})
      return true
    }
    // At altitude, keep the player's horizontal position and clear the canopy vertically.
    for (let dy=.5;dy<=24;dy+=.5) {
      const y = Math.max(swimDepth,p.y)+dy
      if (clearAt(p.x,y,p.z)) {p.y=y;return true}
    }
    return false
  }

  let ledge = 0
  function ledgeAhead(p:Vec,yaw:number) {
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw)
    if (ledge) {
      // The capsule still needs support while it rolls over the lip.
      const lip = raw.raycast(p.x+dx*.5,p.y+.4,p.z+dz*.5,0,-1,0,.4)
      if (lip[0]===ledge && lip[3]>p.y+.01) return true
    }
    const face = raw.raycast(p.x,p.y+.42,p.z,dx,0,dz,.85)
    if (!face.length || plants.vegetation.has(face[0])) return false
    const top = raw.raycast(face[2]+dx*.24,p.y+climb[11]+.04,face[4]+dz*.24,0,-1,0,climb[11])
    if (top[0]!==face[0] || top[3]-p.y<=.38 || top[3]-p.y>climb[11]) return false
    ledge = face[0]
    return true
  }
  function exert(p:{speed:number,action:string,stamina:number},opts:Exertion){
    const {climbing,rise,grounded,running,swimming,heavy,flags,dt,recovering}=opts
    const effort = climbing && rise > land[11] && grounded
    const sprint = running && p.speed > 4
    p.action = swimming ? 'swim' : effort ? 'climb' : !grounded ? 'jump' :
      sprint ? 'run' : p.speed > .1 ? 'walk' : 'idle'
    const strokes=swimming && p.speed>.1
    const change = effort ? -14 : sprint ? -8 : strokes ? (running ? -6 : 1.5) :
      grounded && !(heavy && p.speed>.1) ? 10 : 0
    p.stamina = Math.max(0, Math.min(100, p.stamina + change * dt - (flags & 8 ? 6 : 0)))
    return p.stamina <= 0 || (recovering && p.stamina < 15)
  }
  return {sync:plants.sync,recover,ledgeAhead,resetLedge(){ledge=0},waterSupport,exert}
}

interface HarvestState {player:Vec,elapsed:number,resources:Record<string,number>}
interface Source extends Vec {id:string,type:string}
export function createHarvestTools(sources:Record<string,{delay:number}>,options:{fixed?:readonly string[]}={}){
  const fixedIds=new Set(options.fixed)
  function harvestAge(s:HarvestState,point:Source){
    return s.elapsed-s.resources[point.id]+(sources[point.type]?.delay??0)
  }
  function nearest<T extends Source>(s:HarvestState,world:{markers:readonly T[]}){
    let best=Infinity, result:T|undefined
    for(const point of world.markers){
      const dx=s.player.x-point.x,dz=s.player.z-point.z,d=dx*dx+dz*dz
      const fixed=fixedIds.has(point.id)
      if(d>=best||Math.abs(s.player.y-point.y)>3||d>(fixed?16:9))continue
      if(!fixed&&(!Object.hasOwn(sources,point.type)||s.resources[point.id]>s.elapsed))continue
      best=d
      result=point
    }
    return result
  }
  return {harvestAge,nearest}
}
