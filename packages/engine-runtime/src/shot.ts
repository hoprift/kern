import type { EngineBridge } from './engine-bridge.ts'

type Point = [number, number, number]
type Scene = Pick<EngineBridge['raw'], 'raycast'>

// Keep eye occlusion separate from target geometry. The caller owns both snapshots.
export function observeShot(walls: Scene, targets: Scene, camera: Point, direction: Point, eye?: Point) {
    const length = Math.hypot(...direction)
    if (![...camera,...direction,...(eye??[]),length].every(Number.isFinite) || !length)
        throw new RangeError('Invalid ray')
    const unit = direction.map(n=>n/length) as Point
    const wall = walls.raycast(...camera,...unit,125)
    const limit = wall[1] ?? 125
    const hit = targets.raycast(...camera,...unit,limit)
    const target = hit[1]<limit ? hit[0] : null
    const distance = target===null ? limit : hit[1]
    const impact = camera.map((n,i)=>n+distance*unit[i]) as Point
    if(eye){
        const delta=impact.map((n,i)=>n-eye[i])
        const reach=Math.hypot(...delta)
        if(reach>0){
            const ray=delta.map(n=>n/reach) as Point
            const block=walls.raycast(...eye,...ray,Math.min(1.5,reach))
            if(block[1]<1.5 && block[1]+.002<reach)
                return {blocked:true,target:null,impact:eye.map((n,i)=>n+block[1]*ray[i]) as Point}
        }
    }
    return {blocked:false,target,impact}
}
