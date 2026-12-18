import * as T from 'three'
import { SpatialAudio } from '../../../packages/engine-runtime/src/spatial-audio.ts'
import { settings } from '../../../packages/engine-runtime/src/controls.ts'
import { cue } from '../../../packages/engine-runtime/src/cues.ts'
import type { Standing } from '../../../packages/engine-runtime/src/round.ts'

export function feedback(scene: T.Scene, camera: T.Camera, vehicle: boolean) {
    const panel = document.createElement('details')
    panel.className = 'feedback'
    panel.innerHTML =
        '<summary>Ton & Effekte</summary><label>Lautstärke<input type="range" min="0" max="100" value="0"></label><label>Klang<select><option value="natural">Natürlich</option><option value="quiet">Leise</option><option value="focus">Signale</option></select></label><label><input type="checkbox"> Partikel</label>'
    document.body.append(panel)
    const volume = panel.querySelector('input')!,
        mix = panel.querySelector('select')!,
        fx = panel.querySelector<HTMLInputElement>('[type=checkbox]')!
    fx.checked = !matchMedia('(prefers-reduced-motion: reduce)').matches
    let audio: SpatialAudio | undefined
    panel.oninput = () => {
        if (+volume.value && !audio) {
            audio = new SpatialAudio()
            void audio.resume()
        }
        const cfg = settings()
        cfg.volume = +volume.value / 100
        cfg.mix = mix.value as typeof cfg.mix
        audio?.configure(cfg)
    }
    const vertices = new Float32Array(96 * 3)
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(vertices, 3))
    const sparks = new T.Points(
        geometry,
        new T.PointsMaterial({
            color: 0xffe26e,
            size: vehicle ? 0.17 : 0.09,
            transparent: true,
            depthWrite: false,
        })
    )
    sparks.visible = false
    sparks.frustumCulled = false
    scene.add(sparks)
    const before = new T.Vector3(),
        direction = new T.Vector3(),
        forward = new T.Vector3(),
        displacement = new T.Vector3()
    let last: Standing | undefined,
        time = 2,
        stride = 0,
        tick = -1,
        signedSpeed = 0
    function quiet() {
        audio?.update(camera.position, camera.getWorldDirection(direction), before, 0, false)
        last = undefined
        signedSpeed = 0
        sparks.visible = false
        time = 2
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) quiet()
    })
    return {
        quiet,
        update(p: T.Vector3, row: Standing, hz: number, current: number, dt: number, active: boolean, orientation: T.Quaternion) {
            if (!active || document.hidden) {
                if (last) quiet()
                return
            }
            if (last?.actor !== row.actor || current < tick || current - tick > hz / 2) {
                quiet()
                before.copy(p)
            }
            const sound = cue(last, row, hz)
            const distance = before.distanceTo(p)
            // A render frame can repeat a simulation tick. Keep the previous pitch then.
            if (vehicle && current > tick) {
                forward.set(0,0,1).applyQuaternion(orientation)
                signedSpeed = T.MathUtils.clamp(displacement.subVectors(p,before).dot(forward)*hz/(current-tick),-60,60)
            }
            audio?.update(
                camera.position,
                camera.getWorldDirection(direction),
                p,
                Math.abs(signedSpeed),
                vehicle && row.phase === 'running',
                undefined, current/hz, signedSpeed
            )
            if (sound) audio?.play(sound, p)
            if (!vehicle && distance < 1 && row.phase === 'running' && (stride += distance) > 1.65) {
                audio?.play('step', p)
                stride = 0
            }
            if (fx.checked && (sound === 'gate' || sound === 'victory')) {
                sparks.position.copy(p)
                time = 0
                sparks.material.color.setHex(sound === 'victory' ? 0xffcf53 : 0x72ffd7)
            }
            time += dt
            sparks.visible = fx.checked && time < 0.9
            if (sparks.visible) {
                for (let i = 0; i < 96; i++) {
                    const r = (1 + (i % 9) * 0.34) * time * (vehicle ? 2 : 1)
                    vertices[3 * i] = Math.cos(i * 2.4) * r
                    vertices[3 * i + 1] = (2 + (i % 7)) * time - 5 * time * time
                    vertices[3 * i + 2] = Math.sin(i * 2.4) * r
                }
                geometry.attributes.position.needsUpdate = true
                sparks.material.opacity = 1 - time / 0.9
            }
            last = row
            before.copy(p)
            tick = current
        },
        dispose() {
            audio?.dispose()
            geometry.dispose()
            sparks.material.dispose()
        },
    }
}
