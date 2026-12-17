// Position-only observer fed by verified replica frames. Racing uses -Z as progress.
type Pose = { stamp: number; arrival: number; x: number; y: number; z: number; speed: number }
export class RemoteView {
    private readonly racing: boolean
    private readonly frames: Pose[] = []
    private readonly position = new Float64Array(3)
    private delay = Infinity
    private display = -Infinity

    constructor(racing: boolean) { this.racing = racing }

    push(poses: Float32Array, index: number, stamp: number, arrival: number) {
        const x = poses[index], y = poses[index+1], z = poses[index+2]
        if (![x,y,z,stamp,arrival].every(Number.isFinite)) throw RangeError('Invalid remote pose')
        const frames = this.frames, last = frames.at(-1)
        if (last && stamp <= last.stamp) return
        const elapsed = last ? stamp-last.stamp : 0
        const speed = last ? (z-last.z)*1000/elapsed : 0
        if (!this.racing && last && (elapsed>200 || arrival-last.arrival>250 ||
            Math.hypot(x-last.x,y-last.y,z-last.z)>3)) {
            frames.length = 0
            this.delay = Infinity
        }
        if (!frames.length) this.position.set([x,y,z])
        this.delay = Math.min(this.delay+.35,arrival-stamp)
        frames.push({x,y,z,stamp,arrival,speed})
        if (frames.length > (this.racing ? 6 : 10)) frames.shift()
    }

    sample(now: number, dt: number) {
        const frames = this.frames
        if (!frames.length || !Number.isFinite(now) || !(dt>=0 && dt<=1) || now<this.display)
            throw RangeError('Invalid observer clock')
        if (now===this.display) return this.position
        this.display = now
        const at = now-(this.racing ? 50 : this.delay+55)
        while (frames.length>1 && frames[1].stamp<=at) frames.shift()
        const [a,b] = frames
        const f = b ? Math.max(0,(at-a.stamp)/(b.stamp-a.stamp)) : 0
        const extrapolate = this.racing && !b ? a.speed*Math.min(.13,Math.max(0,at-a.stamp)/1000) : 0
        const gain = this.racing ? -Math.expm1(-38*dt) : 1
        const p = this.position
        p[0] += gain*(a.x+(b ? f*(b.x-a.x) : 0)-p[0])
        p[1] += gain*(a.y+(b ? f*(b.y-a.y) : 0)-p[1])
        p[2] += gain*(a.z+(b ? f*(b.z-a.z) : extrapolate)-p[2])
        return p
    }
}
