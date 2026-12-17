// Loaded by the local test overlay with the game's own Three.js instance.
import {Group,Ray,Vector3,Box3} from 'three'
import {createAvatar} from '/avatar.js'
import {createSight} from '/sight.js'
import {createMovement} from '/movement.js'

export function trial(seat){
    const player=createMovement([],-21), avatar=createAvatar(0,false)
    const sight=createSight([],new Group())
    player.position.z=seat?17:-17
    const point=new Vector3()
    let tick=0
    return {
        move(){
            const keys=new Set([tick%120<60?'KeyD':'KeyA'])
            const sample=kernProbe.before(player,keys,1/120,'duel',[],0,0)
            player.update(1/120,keys,0)
            kernProbe.after(sample,player)
            tick++
            return {x:player.position.x,y:0,z:player.position.z}
        },
        trace(peer,active){
            const own=player.position
            const other=new Vector3(peer.x,peer.y,peer.z)
            const origin=(seat===active?own:other).clone().add(new Vector3(0,1.58,0))
            avatar.root.position.copy(seat===active?other:own)
            avatar.update({dt:1/60,speed:4,grounded:true,vertical:0,aim:0,mantle:0,pitch:0})
            avatar.root.updateMatrixWorld(true)
            const meshes=avatar.hitMeshes.filter(m=>m.visible&&m.parent.visible)
            const head=meshes.find(m=>m.parent.name==='head')
            const aim=new Box3().setFromObject(head).getCenter(new Vector3())
            const direction=aim.sub(origin).normalize()
            const ref=sight.trace(new Ray(origin,direction),origin,[{bot:avatar}])
            if(!ref.victim||!ref.head)throw Error('Referenzstrahl verfehlt')
            const faces=new Float64Array(100000)
            let at=0
            for(const mesh of meshes){
                const {index,attributes:{position}}=mesh.geometry
                for(let i=0;i<(index||position).count;i++){
                    if(i%3===0)faces[at++]=mesh.parent.name==='head'?2:1
                    point.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld).toArray(faces,at)
                    at+=3
                }
            }
            if(at>faces.length)throw Error('Zu viele Dreiecke')
            const ray=new Float64Array(14)
            ray.set([...origin,...direction,...origin,1])
            return {faces:faces.slice(0,at),ray,distance:own.distanceTo(other),head:ref.head}
        }
    }
}
