import './trial.css'
import { feedback } from './feedback.ts'
import { lobby } from './lobby.ts'
import * as T from 'three'
import * as wasm from '@engine-wasm'
import { loadRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import { decodeMeta } from '../../../packages/engine-runtime/src/replay.ts'
import { trialCourse, multiplayerCourse, lineup } from '../../../packages/engine-runtime/src/trials.ts'
import { RESPAWN } from '../../../packages/engine-runtime/src/round.ts'
import { GameSession } from '../../../packages/engine-runtime/src/session.ts'
import { buildCourse } from '../../../packages/engine-runtime/src/character.ts'
import { testTrack } from '../../../packages/engine-runtime/src/track.ts'
import { Figure, courseMeshes } from './scenes/character.ts'
import { CarModel, trackObstacles } from './scenes/racing.ts'
import { batchStatics, createRenderer, disposeObject, resizeRenderer } from '@kern/renderer-three'

const query = new URLSearchParams(location.search)
const network = query.has('net')
const probe = !network && query.has('kern-test')
const car = document.body.dataset.scene === 'racing'
const scene = car ? 'racing' : 'character'
const runtime = await loadRuntime(wasm)
const renderer = createRenderer(document.querySelector('canvas')!)
const view = new T.Scene()
view.background = new T.Color(0xc5e1ed)
view.fog = new T.FogExp2(0xc5e1ed, car ? 0.014 : 0.026)
const camera = new T.PerspectiveCamera(54, 1, 0.05, 280)
function resize() {
    resizeRenderer(renderer, camera, innerWidth, innerHeight, Math.min(1.5, devicePixelRatio))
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
const solo = query.has('solo') && !probe && !network
const duo = query.has('duo') && !solo && !network
const { gates, width, height, rules } = solo ? trialCourse(scene) : multiplayerCourse(scene)
const players = solo ? undefined : duo ? (['human', 'human'] as const) : lineup
const switcher = document.querySelector<HTMLSelectElement>('#mode')!
switcher.value = network ? 'net' : solo ? 'solo' : duo ? 'duo' : 'bots'
switcher.onchange = () => (location.search = switcher.value === 'bots' ? '' : '?' + switcher.value)
if (solo || duo || network)
    for (const link of document.querySelectorAll<HTMLAnchorElement>('nav a')) link.search = switcher.value
if (duo)
    document.querySelector('footer div')!.textContent = car
        ? 'P1 · WASD / Leertaste / F   ·   P2 · Pfeiltasten / Enter / M'
        : 'P1 · WASD / Leertaste / Shift / F   ·   P2 · Pfeiltasten / Enter / Strg rechts / M'
const danger = new T.MeshBasicMaterial({ color: 0xff755e })
for (const zone of rules.forbidden!)
    box(zone.center[0], 0.025, zone.center[2], zone.half[0] * 2, 0.02, zone.half[2] * 2, danger)
if (car) {
    box(0, -0.11, 0, 220, 0.2, 220, new T.MeshStandardMaterial({ color: 0x568b83 }))
    box(60, -0.05, 0, 23, 0.1, 218, concrete)
    view.add(trackObstacles(testTrack()))
    for (const x of [49, 71]) {
        box(x, 0.02, 0, 0.2, 0.03, 218, paint)
        for (let z = -10; z < 106; z += 4) box(x, 0.04, z, 0.6, 0.04, 2, glow)
    }
    for (let z = -10; z < 100; z += 7) box(60, 0.02, z, 0.18, 0.01, 3, paint)
} else {
    view.add(batchStatics(courseMeshes(buildCourse())))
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
const board = document.querySelector<HTMLOListElement>('#ranking')!
board.hidden = solo
const colors = [car ? 0xe0483e : 0x3f7fd8, 0xffac37, 0x9667fb, 0x24cdaf].slice(0, players?.length ?? 1)
const opponents = solo
    ? []
    : colors.slice(1).map((color) => {
          const avatar = car ? new CarModel() : new Figure()
          avatar.root.traverse((m) => {
              if (m instanceof T.Mesh && m.material.color?.getHex() === colors[0])
                  m.material.color.setHex(color)
          })
          const contact = shadow.clone()
          view.add(avatar.root, contact)
          return { avatar, contact }
      })
const lines = solo
    ? []
    : colors.map((color, i) => {
          const line = document.createElement('li')
          line.style.setProperty('--swatch', '#' + color.toString(16).padStart(6, '0'))
          line.innerHTML =
              '<strong></strong><i></i><span>' +
              (duo ? 'P' + (i + 1) : i ? 'Bot ' + i : 'Du') +
              '</span><b></b><small></small>'
          board.append(line)
          return line
      })

const $ = (id: string) => document.getElementById(id) as HTMLButtonElement
const note = document.querySelector('aside')!
const timer = document.querySelector('time')!
const bar = document.querySelector('progress')!
const keys = new Set<string>()
let game: GameSession,
    score = 0,
    finish = false,
    pendingRespawn = false,
    secondRespawn = false,
    previousZ = 0,
    playing = false
let best: Uint8Array | undefined
let savedHash = ''
let started = false
function begin(bytes?: Uint8Array) {
    const next = bytes
        ? GameSession.replay(runtime, bytes)
        : GameSession.load(runtime, { scene, rules, players })
    game?.dispose()
    game = next
    playing = !!bytes
    started = playing || probe
    score = previousZ = 0
    finish = false
    keys.clear()
    pendingRespawn = secondRespawn = false
    arches.forEach((g) => (g.visible = true))
    game.onEvent((e) => {
        if (e.type === 'respawn' && e.actor === game.actor) pendingRespawn = false
        if (e.type === 'respawn' && e.actor === game.actors[1]) secondRespawn = false
    })
    if (!playing && !network) game.record()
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
const file = document.querySelector<HTMLInputElement>('#file')!
$('load').onclick = () => file.click()
file.onchange = async () => {
    const chosen = file.files?.[0]
    file.value = ''
    if (!chosen) return
    if (game.status === 'running') pause()
    try {
        const bytes = new Uint8Array(await chosen.arrayBuffer())
        const meta = decodeMeta(runtime, bytes)
        if (
            meta.scene !== scene ||
            meta.tickRate !== 60 ||
            JSON.stringify(meta.players) !== JSON.stringify(players) ||
            JSON.stringify(meta.rules) !== JSON.stringify(rules)
        )
            throw Error('Bitte dieselbe Strecke und denselben Modus öffnen.')
        const summary = JSON.parse(runtime.wasm.replay_summary(bytes))
        if (!summary.ok || !summary.ticks) throw Error('Leere Aufnahme')
        begin(bytes)
        savedHash = summary.final_hash
        best = bytes
        $('export').disabled = false
        $('replay').disabled = false
    } catch (error) {
        note.textContent = (error as Error).message
    }
}
$('export').onclick = () => {
    if (!best) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([best as BlobPart], { type: 'application/octet-stream' }))
    a.download = scene + '-' + switcher.value + '-round.rply'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
addEventListener('keydown', (e) => {
    if (network) {
        if (!room?.ready || e.target === switcher) return
        if (e.code === 'Space') e.preventDefault()
        if (!e.repeat && e.code === 'KeyF') pendingRespawn = true
        keys.add(e.code)
        return
    }
    if (e.target === switcher && ['ArrowDown', 'ArrowUp', 'Enter', 'Space'].includes(e.code)) return
    if (e.code === 'Space' || (duo && e.code === 'Enter')) e.preventDefault()
    if (duo && !e.repeat && e.code === 'KeyM' && !playing && game.standings[1].phase === 'running')
        secondRespawn = true
    if (!e.repeat && e.code === 'KeyR') begin()
    if (!e.repeat && e.code === 'KeyF' && !playing && game.round?.phase === 'running') pendingRespawn = true
    if (!e.repeat && e.code === 'KeyP') pause()
    if (
        !started &&
        (['KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code) || (duo && e.code.startsWith('Arrow')))
    ) {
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
const watching = query.has('film') || query.has('watch')
const spectator =
    query.has('watch') && network
        ? (await import('./observer.ts')).observe(runtime, query.get('watch')!, scene)
        : null
const room =
    spectator ??
    (network
        ? watching
            ? await (await import('./film.ts')).playFilm(runtime, query, scene).catch((err) => {
                  alert(err.message)
                  location.replace('?net')
                  return null
              })
            : lobby(runtime, scene)
        : null)
if (room) {
    board.hidden = true
    note.hidden = true
    for (const entry of opponents) entry.avatar.root.visible = entry.contact.visible = false
}
const effects = probe ? null : feedback(view, camera, car)
const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
const follow = new T.Vector3(),
    look = new T.Vector3()
function draw(dt: number, testing = false) {
    if (room && !room.ready && dt > 0) {
        board.hidden = note.hidden = true
        effects?.quiet()
        keys.clear()
        pendingRespawn = false
        return
    }
    const online = room?.ready ? room : null
    const session = online?.game ?? game
    const active = session.status === 'running'
    const secondary = duo
        ? new Map([
              [
                  game.actors[1],
                  {
                      x: axis('ArrowRight', 'ArrowLeft'),
                      y: axis('ArrowUp', 'ArrowDown'),
                      actions:
                          (secondRespawn ? RESPAWN : 0) |
                          (keys.has('Enter') ? (car ? 1 : 2) : 0) |
                          (!car && keys.has('ControlRight') ? 4 : 0),
                  },
              ],
          ])
        : undefined
    const input = {
        x: axis('KeyD', 'KeyA'),
        y: testing ? 1 : axis('KeyW', 'KeyS'),
        actions:
            (pendingRespawn ? RESPAWN : 0) |
            (keys.has('Space') ? (car ? 1 : 2) : 0) |
            (!car && keys.has('ShiftLeft') ? 4 : 0),
    }
    const seat = online?.seat ?? 0
    const snap = online
        ? { ids: session.actors, stride: 7, data: online.sample(input) }
        : game.frame(dt, input, secondary)
    if (online) {
        board.hidden = note.hidden = false
        pendingRespawn = false
    }
    const o = snap.ids.indexOf(session.actors[seat]) * snap.stride
    model.position.fromArray(snap.data, o)
    model.quaternion.fromArray(snap.data, o + 3)
    const order = [seat, ...session.actors.map((_, i) => i).filter((i) => i !== seat)]
    for (const [index, { avatar, contact }] of opponents.entries()) {
        if (online) {
            avatar.root.visible = contact.visible = index + 1 < order.length
            if (!avatar.root.visible) continue
        }
        const offset = snap.ids.indexOf(session.actors[order[index + 1]]) * snap.stride
        const pos = avatar.root.position
        const dz = snap.data[offset + 2] - pos.z
        pos.fromArray(snap.data, offset)
        avatar.root.quaternion.fromArray(snap.data, offset + 3)
        contact.position.set(pos.x, Math.max(0.035, pos.y - (car ? 0.47 : 1.6)), pos.z)
        const speed = Math.min(32, Math.abs(dz) / Math.max(dt, 0.001))
        if (active && avatar instanceof Figure) avatar.update({ height: 1.8, speed, grounded: true }, dt)
        else if (active && avatar instanceof CarModel) avatar.update(speed, 0, dt)
    }
    const standings = session.standings
    const round = standings[seat]
    for (const [i, line] of lines.entries()) {
        if (online) {
            line.hidden = i >= order.length
            if (line.hidden) continue
            const label = (i || watching ? '' : 'Du · ') + online.names[order[i]]
            if (line.children[2].textContent !== label) line.children[2].textContent = label
            line.style.opacity = online.connected[order[i]] ? '1' : '0.5'
        }
        const row = standings[order[i]]
        const time =
            row.phase === 'won'
                ? (row.elapsed / session.tickRate).toFixed(2) + ' s'
                : row.phase === 'timeout'
                  ? 'Zeit aus'
                  : row.phase === 'blocked'
                    ? 'Blockiert'
                    : row.goals + '/4'
        const values = [String(row.rank), String(row.score), time]
        const nodes = [line.children[0], line.children[3], line.children[4]]
        nodes.forEach((node, j) => {
            if (node.textContent !== values[j]) node.textContent = values[j]
        })
        line.style.order = String(row.rank)
    }
    score = round.goals
    finish = playing ? game.finished : standings.every((s) => ['won', 'timeout', 'blocked'].includes(s.phase))
    const cleared = duo ? round.maskLow & standings[1].maskLow : round.maskLow
    arches.forEach((g, i) => (g.visible = !(cleared & (1 << i))))
    const p = model.position
    if (active) {
        if (figure)
            figure.update(
                online
                    ? {
                          height: 1.8,
                          speed: Math.min(10, Math.abs(p.z - previousZ) / Math.max(dt, 0.001)),
                          grounded: true,
                      }
                    : game.characterState()!,
                dt
            )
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
    if (duo) {
        const q = opponents[0].avatar.root.position
        const scale = Math.max(
            car ? 10 : 6,
            (Math.abs(p.x - q.x) * 1.6) / camera.aspect,
            Math.abs(p.z - q.z) * 1.5
        )
        look.copy(p).lerp(q, 0.5)
        if (view.fog instanceof T.FogExp2) view.fog.density = Math.min(car ? 0.014 : 0.026, 0.48 / scale)
        if (camera.far < scale * 3) {
            camera.far = scale * 3
            camera.updateProjectionMatrix()
        }
        follow.copy(look)
        follow.y += scale
        follow.z += (car ? -1 : 1) * scale * 0.46
        look.z += (car ? 1 : -1) * scale * 0.18
    }
    if (spectator?.camera === 'top') {
        look.copy(p)
        follow.copy(p)
        follow.y += car ? 28 : 15
        follow.z += 0.1
    } else if (spectator?.camera === 'side') {
        look.copy(p)
        follow.copy(p)
        follow.x += car ? 12 : 6
        follow.y += 3
    }
    camera.position.copy(follow)
    camera.lookAt(look)
    if (online && finish) {
        note.textContent = 'Platz ' + round.rank + ' · ' + round.score + ' Punkte'
    } else if (finish && !$('pause').disabled) {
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
            : duo
              ? standings[0].rank === standings[1].rank
                  ? 'Gleichstand'
                  : 'Platz 1 · P' + (standings[0].rank === 1 ? 1 : 2)
              : round.phase === 'won'
                ? (solo ? 'Ziel erreicht' : 'Platz ' + round.rank) + ' · ' + round.score + ' Punkte'
                : round.phase === 'timeout'
                  ? 'Zeit abgelaufen · R für Neustart'
                  : 'Kein freier Startpunkt'
    } else if (active && !finish) {
        note.textContent =
            (playing ? 'Replay · ' : '') +
            (round.countdown
                ? 'Start in ' + Math.ceil(round.countdown / session.tickRate)
                : round.phase === 'won'
                  ? 'Im Ziel · Warte auf die anderen'
                  : 'Tor ' + (score + 1) + ' von 4')
    }
    timer.textContent = (
        rules.limitTicks / 60 -
        (duo ? Math.max(round.elapsed, standings[1].elapsed) : round.elapsed) / session.tickRate
    ).toFixed(2)
    bar.value = score
    $('score').textContent = score + ' / 4 · ' + round.score + ' Pkt.'
    effects?.update(p, round, session.tickRate, session.tick, dt, active, model.quaternion)
    renderer.render(view, camera)
}
if (probe) {
    const { runProbe } = await import('./trial-probe.ts')
    await runProbe(
        runtime,
        scene,
        draw,
        () => ({
            tick: game.tick,
            score,
            hash: game.hash,
            done: $('pause').disabled,
            round: game.round!,
            standings: game.standings,
        }),
        () => begin(best),
        duo,
        () => best!
    )
} else {
    if (room) draw(0)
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
        effects?.dispose()
        removeEventListener('resize', resize)
        disposeObject(view)
        renderer.dispose()
    }
})
