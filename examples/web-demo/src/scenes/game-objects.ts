import * as T from 'three'
import type {GameObject} from '../../../../packages/engine-runtime/src/game-definition.ts'

// Debug primitives for editable volumes. No scene-specific rules live in the renderer.
function box(group:T.Group,color:number,w:number,h:number,d:number,x:number,y:number,z:number,lit=false) {
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color}))
  mesh.position.set(x,y,z)
  mesh.castShadow=!lit
  mesh.receiveShadow=true
  group.add(mesh)
  return mesh
}

export function gameObject(o:GameObject & {center:number[]},resource:string) {
  const root=new T.Group()
  root.position.fromArray(o.center)
  const [x,y,z]=o.half
  const dark=0x172842, mint=0x48ffce,amber=0xffac29
  let crystal:T.Mesh|undefined
  if(o.kind==='pickup') {
    const coin=resource==='Münzen',energy=resource==='Energiekerne'
    const geometry=coin?new T.CylinderGeometry(.52,.52,.14,24).rotateX(Math.PI/2):
      energy?new T.IcosahedronGeometry(.43):new T.OctahedronGeometry(.47)
    crystal=new T.Mesh(geometry,new T.MeshStandardMaterial({
      color:coin?0xffd340:0x42ecff,emissive:coin?0xbb6008:0x086faa,roughness:.18,metalness:.3,flatShading:true}))
    if(!coin&&!energy)crystal.scale.set(.72,1.35,.72)
    if(coin||energy){
      const orbit=new T.Mesh(new T.TorusGeometry(coin ? .42 : .58,.03,8,36),new T.MeshBasicMaterial({color:coin?0xffef86:mint}))
      if(coin)orbit.position.z=.08
      else orbit.rotation.x=.65
      crystal.add(orbit)
      if(coin){
        const back=orbit.clone()
        back.position.z=-.08
        crystal.add(back)
      }
    }
    root.add(crystal)
    const ring=new T.Mesh(new T.TorusGeometry(.56,.038,8,32),new T.MeshBasicMaterial({color:mint}))
    ring.rotation.x=Math.PI/2
    ring.position.y=-o.center[1]+.06
    root.add(ring)
  } else if(o.kind==='gate'||o.kind==='finish') {
    const color=o.kind==='gate'?0x22dbff:mint
    for(const side of [-1,1]) {
      box(root,dark,.32,2*y,.36,side*x,0,0)
      box(root,color,.09,2*y,.4,side*(x-.16),0,0,true)
      box(root,dark,.66,.6,.75,side*x,-y+.3,0)
    }
    box(root,dark,2*x+.55,.45,.46,0,y,0)
    box(root,color,2*x+.55,.12,.48,0,y-.21,0,true)
    if(o.kind==='finish') for(let i=0;i<16;i++) for(let j=0;j<2;j++)
      box(root,(i+j)%2?0xffffff:dark,x/8,.17,.48,(i-7.5)*x/8,y+.17*j,0,true)
  } else if(o.kind==='hazard') {
    box(root,0xff391e,2*x,2*y,2*z,0,0,0,true)
    for(let i=-4;i<=4;i++) box(root,amber,x*.08,.02,2*z,i*x/5,y,0,true)
  } else if(o.kind==='switch') {
    box(root,amber,2*x,.04,2*z,0,.03-o.center[1],0,true)
    box(root,dark,1.9*x,.05,1.9*z,0,.04-o.center[1],0)
    box(root,amber,.55,1,.55,x-.35,.5-o.center[1],0)
    box(root,mint,.62,.15,.62,x-.35,1-o.center[1],0,true)
  } else {
    box(root,o.kind==='door'?0xe47c24:dark,2*x,2*y,2*z,0,0,0)
    box(root,o.kind==='door'?amber:mint,2*x+.02,.08,2*z+.02,0,y-.1,0,true)
  }
  return {root,draw(time:number,done:boolean,opened:boolean) {
    root.visible=!opened && !(done&&o.kind==='pickup')
    if(crystal) {
      crystal.rotation.y=time*2
      crystal.position.y=.12*Math.sin(time*3)
    }
  }}
}

export function arenaFloor(root:T.Group,vehicle:boolean) {
  const length=150
  box(root,0x243650,11,.02,length,0,0,0)
  for(const side of [-1,1]) {
    box(root,0x6a87b4,.12,.03,length,side*5,0,0,true)
    for(let i=-18;i<=18;i++) {
      box(root,0xc0e2ff,.13,.04,1.7,side*(vehicle?2.6:4.7),0,i*4,true)
      box(root,0x384761,1,.03,2,side*7,0,i*4)
    }
  }
}
