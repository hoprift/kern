const events = ["", 'jump', 'land', 'mantle', 'slide', 'step']

// The first 34 slots are also the server snapshot. Input and events are ephemeral.
// Mirror backend/src/traversal.rs. Kern still resolves every collision and
// owns jump buffering, landing, air steering and standing clearance.
function traverse(p:Float64Array, boxes:Float64Array, knife:boolean, event:Listener|undefined, read:()=>void, shooter_motion:Motion) {
  const dt = Math.min(.15,p[34])
  const run = knife && p[42] && p[38]<0 && !p[40] && !p[41]
  // Slot 42 is derived from the equipped weapon, never a client-supplied speed.
  if(p[42]) p[42] = run ? 2 : 3
  const count = run ? Math.max(1,Math.ceil(dt*120)) : 1
  const h = p[34] = dt/count
  for(let i=0;i<count;i++){
    const speed = Math.hypot(p[3],p[5])
    if(p[8] && p[6] && p[39] && !(p[23]&1) && speed>0){
      // Reward a timely slide exit. Late jumps retain less of the impulse.
      const boost = Math.min(11.6/speed,1+.18*Math.max(0,p[27])/.78)
      p[3]*=boost
      p[5]*=boost
    }else if(!p[6] && !p[20] && p[37] && speed>7.51){
      // Bank a fast exit with A/D, retaining the magnitude of the impulse.
      const turn = p[37]*Math.min(.2,1.4*h)
      const x = p[3]
      p[3]=x*Math.cos(turn)-p[5]*Math.sin(turn)
      p[5]=x*Math.sin(turn)+p[5]*Math.cos(turn)
    }
    const climbing = p[20]>0
    if(!shooter_motion(p, boxes)) throw Error('Kern konnte die Bewegung nicht berechnen')
    if(!climbing && p[20] && p[42] && p[18]-p[21]<=1.15){
      // Kern verified the swept mantle volume. Slot 33 records the vault
      // exit speed through prediction rewinds, even after releasing sprint.
      p[33]=Math.max(6,Math.min(speed,10))
      p[20]=.19
    }else if(climbing && !p[20] && p[33]){
      const x=p[17]-p[14], z=p[19]-p[16]
      const scale=p[33]/Math.max(.001,Math.hypot(x,z))
      p[3]=x*scale
      p[5]=z*scale
      p[33]=0
    }
    read()
    if(event) for(let j=44;j<64 && p[j];j++) event(events[p[j]])
  }
}

type Listener=(event:string)=>void
type Motion=(p:Float64Array,boxes:Float64Array)=>boolean
interface ActorBox {active:boolean;x:number;y:number;z:number;crouch:number}
interface VectorPort { toArray(target:Float64Array,offset?:number):unknown; fromArray(source:Float64Array,offset?:number):unknown }
export function createTraversal<V extends VectorPort>({position,velocity,shooter_motion,bounds:buffer,minZ=-68,opponent}:{
  position:V;velocity:V;shooter_motion:Motion;bounds:(header:number)=>()=>Float64Array;minZ?:number;opponent?:ActorBox|ActorBox[]
}) {
  const player = {position, velocity, knife:false, grounded:true, sprinting:false, slide:false, sneak:false,
    silent:false, crouch:0, mantle:0, land:0, update, step, restore, snapshot}
  const packet = new Float64Array(64)
  packet[43] = minZ
  const others=opponent ? [opponent].flat() : []
  const bounds = buffer(others.length*6)
  function colliders() {
    const data = bounds()
    let offset=others.length*6
    for(let i=others.length-1;i>=0;i--){
      const {active,x,y,z,crouch}=others[i]
      if(!active)continue
      offset-=6
      data.set([x-.28,y,z-.28,x+.28,y+1.8-.62*crouch,z+.28],offset)
    }
    return offset ? data.subarray(offset) : data
  }

  function store() {
    position.toArray(packet)
    velocity.toArray(packet, 3)
    packet[6] = +player.grounded
    packet[7] = +player.sprinting
    packet[8] = +player.slide
    packet[9] = +player.sneak
    packet[10] = +player.silent
    packet[11] = player.crouch
    packet[12] = player.mantle
    packet[13] = player.land
  }

  function read() {
    position.fromArray(packet)
    velocity.fromArray(packet, 3)
    player.grounded = !!packet[6]
    player.sprinting = !!packet[7]
    player.slide = !!packet[8]
    player.sneak = !!packet[9]
    player.silent = !!packet[10]
    player.crouch = packet[11]
    player.mantle = packet[12]
    player.land = packet[13]
  }

  function snapshot() {
    store()
    return packet.slice(0, 34)
  }

  function restore(motion:ArrayLike<number>) {
    if (!motion || motion.length < 34) return false
    for (let i=0; i<34; i++) if (!Number.isFinite(motion[i])) return false
    for (let i=0; i<34; i++) packet[i] = motion[i]
    read()
    return true
  }

  function step(input:ArrayLike<number>, event?:Listener, knife = player.knife) {
    if (input.length !== 9) throw Error('UngÃ¼ltige Eingabe fÃ¼r Kern')
    store()
    packet.set(input, 34)
    traverse(packet, colliders(), knife, event, read, shooter_motion)
  }

  function update(dt:number, keys:ReadonlySet<string>, yaw:number, event?:Listener, aim = 0) {
    const input = [dt, yaw, aim, +keys.has('KeyD')- +keys.has('KeyA'), +keys.has('KeyS')- +keys.has('KeyW'),
      +keys.has('Space'), +(keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC')),
      +keys.has('KeyG'), +(keys.has('ShiftLeft') || keys.has('ShiftRight'))]
    step(input, event)
    return input
  }

  return player
}
