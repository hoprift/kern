import './trial.css'
import * as T from 'three'
import * as wasm from '@engine-wasm'
import { loadRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import { trialCourse } from '../../../packages/engine-runtime/src/trials.ts'
import { RESPAWN } from '../../../packages/engine-runtime/src/round.ts'
import { GameSession } from '../../../packages/engine-runtime/src/session.ts'
import { buildCourse } from '../../../packages/engine-runtime/src/character.ts'
import { testTrack } from '../../../packages/engine-runtime/src/track.ts'
import { Figure, courseMeshes } from './scenes/character.ts'
import { CarModel, obstacleMesh } from './scenes/racing.ts'

const query = new URLSearchParams(location.search)
const probe = query.has('kern-test')
const car = document.body.dataset.scene === 'racing'
const scene = car ? 'racing' : 'character'
const runtime = await loadRuntime(wasm)
const renderer = new T.WebGLRenderer({ canvas: document.querySelector('canvas')!, antialias: true })
const view = new T.Scene()
view.background = new T.Color(0xc5e1ed)
view.fog = new T.FogExp2(0xc5e1ed, car ? 0.014 : 0.026)
const camera = new T.PerspectiveCamera(54, 1, 0.05, 280)
function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio))
    renderer.setSize(innerWidth, innerHeight, false)
}
resize()
addEventListener('resize', resize)
const sun = new T.DirectionalLight(0xffedce, 2.4)
sun.position.set(-20, 30, 10)
view.add(sun, new T.HemisphereLight(0xe4f6ff, 0xa0b2c2, 1.8))

const vehicle = car ? new CarModel() : null
const figure = car ? null : new Figure()
const model = (vehicle ?? figure!).root
view.add(model)
const tint = car ? 0xdaff64 : 0x77ffdc
const glow = new T.MeshBasicMaterial({ color: tint })
const dark = new T.MeshStandardMaterial({ color: 0x142b37 })
const concrete = new T.MeshStandardMaterial({ color: 0x35485a })
const paint = new T.MeshBasicMaterial({ color: 0xb8cdda })
const unit = new T.BoxGeometry()
function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    material: T.Material,
    parent: T.Object3D = view
) {
    const m = new T.Mesh(unit, material)
    m.position.set(x, y, z)
    m.scale.set(w, h, l)
    parent.add(m)
}
const { gates, width, height, rules } = trialCourse(scene)
const danger = new T.MeshBasicMaterial({ color: 0xff755e })
for (const zone of rules.forbidden!)
    box(zone.center[0], 0.025, zone.center[2], zone.half[0] * 2, 0.02, zone.half[2] * 2, danger)
if (car) {
    box(0, -0.11, 0, 220, 0.2, 220, new T.MeshStandardMaterial({ color: 0x568b83 }))
    box(60, -0.05, 0, 23, 0.1, 218, concrete)
    for (const item of testTrack().obstacles) view.add(obstacleMesh(item))
    for (const x of [49, 71]) {
        box(x, 0.02, 0, 0.2, 0.03, 218, paint)
        for (let z = -10; z < 106; z += 4) box(x, 0.04, z, 0.6, 0.04, 2, glow)
    }
    for (let z = -10; z < 100; z += 7) box(60, 0.02, z, 0.18, 0.01, 3, paint)
} else {
    view.add(courseMeshes(buildCourse()))
    for (let z = 3; z > -27; z -= 2) box(0, 0.01, z, 0.08, 0.01, 0.75, paint)
}
// Low-poly skyline outside the playable lane.
for (let i = 0; i < 48; i++) {
    const theta = i * 2.4
    const h = 7 + ((i * 19) % 26)
    const mountain = new T.Mesh(
        new T.ConeGeometry(12 + (i % 13), h, 6),
        new T.MeshStandardMaterial({ color: i % 2 ? 0x477080 : 0x375369, flatShading: true })
    )
    mountain.position.set(
        (car ? 60 : 0) + Math.cos(theta) * (car ? 85 : 63),
        h / 2 - 3,
        (car ? 45 : -12) + Math.sin(theta) * (car ? 115 : 88)
    )
    view.add(mountain)
}
const arches = gates.map(([x, z]) => {
    const group = new T.Group()
    group.position.set(x, 0, z)
    for (const side of [-1, 1]) {
        box(side * width, height / 2, 0, 0.22, height, 0.3, dark, group)
        box(side * (width - 0.13), height / 2, 0, 0.09, height, 0.32, glow, group)
        box(side * width, 0.25, 0, 0.55, 0.5, 0.75, dark, group)
    }
    box(0, height, 0, 2 * width + 0.25, 0.32, 0.4, glow, group)
    box(0, 0.02, 0, 2 * width, 0.02, 0.28, glow, group)
    view.add(group)
    return group
})
const shadow = new T.Mesh(
    new T.CircleGeometry(car ? 1.5 : 0.42, 32),
    new T.MeshBasicMaterial({ color: 0x101723, transparent: true, opacity: 0.46 })
)
shadow.rotation.x = -Math.PI / 2
view.add(shadow)

const $ = (id: string) => document.getElementById(id) as HTMLButtonElement
const note = document.querySelector('aside')!
const timer = document.querySelector('time')!
const bar = document.querySelector('progress')!
const keys = new Set<string>()
let game: GameSession,
    score = 0,
    finish = false,
    pendingRespawn = false,
    previousZ = 0,
    playing = false
let best: Uint8Array | undefined
let savedHash = ''
let started = false
function begin(bytes?: Uint8Array) {
    game?.dispose()
    game = bytes ? GameSession.replay(runtime, bytes) : GameSession.load(runtime, { scene, rules })
    playing = !!bytes
    started = playing || probe
    score = previousZ = 0
    finish = false
    keys.clear()
    pendingRespawn = false
    arches.forEach((g) => (g.visible = true))
    game.onEvent((e) => {
        if (e.type === 'respawn') pendingRespawn = false
    })
    if (!playing) game.record()
    if (started) game.start()
    $('pause').disabled = false
    $('pause').textContent = started ? 'Pause' : 'Start'
    $('replay').disabled = !best
    note.textContent = playing ? 'Replay läuft' : 'Mit W starten und alle vier Tore durchqueren'
}
function pause() {
    if (finish) return
    if (game.status === 'running') {
        game.pause()
        keys.clear()
        $('pause').textContent = 'Weiter'
        note.textContent = 'Pausiert'
    } else {
        started = true
        game.start()
        $('pause').textContent = 'Pause'
    }
}
$('pause').onclick = pause
$('reset').onclick = () => begin()
$('replay').onclick = () => begin(best)
$('export').onclick = () => {
    if (!best) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([best as BlobPart], { type: 'application/octet-stream' }))
    a.download = scene + '-round.rply'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault()
    if (!e.repeat && e.code === 'KeyR') begin()
    if (!e.repeat && e.code === 'KeyF' && !playing && game.round?.phase === 'running') pendingRespawn = true
    if (!e.repeat && e.code === 'KeyP') pause()
    if (!started && ['KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code)) {
        started = true
        game.start()
        $('pause').textContent = 'Pause'
    }
    keys.add(e.code)
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => {
    keys.clear()
    if (!probe && game.status === 'running') pause()
})
begin()
const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
const follow = new T.Vector3(),
    look = new T.Vector3()
function draw(dt: number, testing = false) {
    const active = game.status === 'running'
    const snap = game.frame(dt, {
        x: axis('KeyD', 'KeyA'),
        y: testing ? 1 : axis('KeyW', 'KeyS'),
        actions:
            (pendingRespawn ? RESPAWN : 0) |
            (keys.has('Space') ? (car ? 1 : 2) : 0) |
            (!car && keys.has('ShiftLeft') ? 4 : 0),
    })
    const o = snap.ids.indexOf(game.actor) * snap.stride
    model.position.fromArray(snap.data, o)
    model.quaternion.fromArray(snap.data, o + 3)
    const round = game.round!
    score = round.goals
    finish = ['won', 'timeout', 'blocked'].includes(round.phase)
    arches.forEach((g, i) => (g.visible = !(round.maskLow & (1 << i))))
    const p = model.position
    if (active) {
        if (figure) figure.update(game.characterState()!, dt)
        if (vehicle) vehicle.update((p.z - previousZ) / Math.max(dt, 0.001), 0, dt)
        previousZ = p.z
    }
    shadow.position.set(p.x, Math.max(0.035, p.y - (car ? 0.47 : 1.6)), p.z)
    if (car) {
        follow.set(0, 4.2, -9.6).applyQuaternion(model.quaternion).add(p)
        look.set(0, 0.85, 7).applyQuaternion(model.quaternion).add(p)
    } else {
        follow.set(p.x, p.y + 3.1, p.z + 5.25)
        look.set(p.x, p.y + 1, p.z - 3)
    }
    camera.position.copy(follow)
    camera.lookAt(look)
    if (finish && (!playing || game.finished) && !$('pause').disabled) {
        game.pause()
        if (!playing) {
            best = game.save()
            savedHash = game.hash
        }
        $('pause').disabled = true
        $('replay').disabled = false
        $('export').disabled = false
        note.textContent = playing
            ? savedHash === game.hash && !game.divergence
                ? 'Replay identisch'
                : 'Replay weicht ab'
            : round.phase === 'won'
              ? 'Ziel erreicht · ' + round.score + ' Punkte'
              : round.phase === 'timeout'
                ? 'Zeit abgelaufen · R für Neustart'
                : 'Kein freier Startpunkt'
    } else if (active && !finish) {
        note.textContent =
            (playing ? 'Replay · ' : '') +
            (round.countdown
                ? 'Start in ' + Math.ceil(round.countdown / 60)
                : 'Tor ' + (score + 1) + ' von 4')
    }
    timer.textContent = ((rules.limitTicks - round.elapsed) / 60).toFixed(2)
    bar.value = score
    $('score').textContent = score + ' / 4 · ' + round.score + ' Pkt.'
    renderer.render(view, camera)
}
if (probe) {
    const { runProbe } = await import('./trial-probe.ts')
    await runProbe(
        runtime,
        scene,
        draw,
        () => ({ tick: game.tick, score, hash: game.hash, done: $('pause').disabled, round: game.round! }),
        () => begin(best)
    )
} else {
    let last = performance.now()
    function frame(now: number) {
        draw(Math.max(0, (now - last) / 1000))
        last = now
        requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
}
addEventListener('pagehide', (e) => {
    if (!e.persisted) {
        game.dispose()
        renderer.dispose()
    }
})
