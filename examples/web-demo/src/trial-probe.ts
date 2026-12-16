import type { RoundState, Standing } from '../../../packages/engine-runtime/src/round.ts'
import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import {
    checkCadence,
    checkRound,
    checkMultiplayer,
} from '../../../packages/engine-runtime/src/session-check.ts'

const raf = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
const heap = () =>
    (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null
function percentile(arr: number[], q: number) {
    return +arr
        .slice()
        .sort((a, b) => a - b)
        [Math.ceil(arr.length * q) - 1].toFixed(3)
}
export async function runProbe(
    runtime: EngineRuntime,
    scene: 'character' | 'racing',
    draw: (dt: number, testing: boolean) => void,
    state: () => {
        tick: number
        score: number
        hash: string
        done: boolean
        round: RoundState
        standings: Standing[]
    },
    replay: () => void,
    duo: boolean,
    recording: () => Uint8Array
) {
    const report: Record<string, unknown> = { scene, ok: false }
    try {
        if (duo) {
            const key = (type: string, code: string) =>
                window.dispatchEvent(new KeyboardEvent(type, { code }))
            key('keydown', 'ArrowUp')
            for (let i = 0; i < 42; i++) draw(0.1, false)
            const s = state().standings
            if (s.length !== 2 || s[0].score !== 0 || s[1].score === 0 || s[1].rank !== 1)
                throw Error('Second player controls failed')
            key('keydown', 'KeyW')
            for (let i = 0; i < 200 && !state().done; i++) draw(0.1, false)
            key('keyup', 'ArrowUp')
            key('keyup', 'KeyW')
            const result = state()
            if (
                !result.done ||
                result.standings.some((row) => row.phase !== 'won') ||
                result.standings[1].rank !== 1
            )
                throw Error('Duo finish failed')
            const file = document.querySelector<HTMLInputElement>('#file')!
            const data = new DataTransfer()
            data.items.add(new File([recording() as BlobPart], 'duo.rply'))
            file.files = data.files
            file.dispatchEvent(new Event('change'))
            for (let i = 0; i < 30 && state().done; i++) await raf()
            if (state().done) throw Error('Replay import failed')
            for (let i = 0; i < 200 && !state().done; i++) draw(0.1, false)
            if (
                !state().done ||
                result.hash !== state().hash ||
                document.querySelector('aside')?.textContent !== 'Replay identisch'
            )
                throw Error('Duo replay failed')
            Object.assign(report, { ok: true, result })
        } else {
            draw(0, true)
            await raf()
            report.firstFrameMs = +performance.now().toFixed(2)
            report.cadence = checkCadence(runtime, scene)
            const rounds = checkRound(runtime, scene)
            if (!rounds.ok) throw Error('Round mismatch ' + JSON.stringify(rounds))
            report.rounds = rounds
            const multiplayer = checkMultiplayer(runtime, scene)
            if (!multiplayer.ok) throw Error('Multiplayer mismatch ' + JSON.stringify(multiplayer))
            report.multiplayer = multiplayer
            if (state().round.phase !== 'countdown' || state().round.countdown !== 120)
                throw Error('Missing countdown')
            const click = (id: string) => document.getElementById(id)!.click()
            click('pause')
            draw(0.1, true)
            if (state().tick !== 0) throw Error('Pause advanced')
            click('pause')
            for (let i = 0; i < 20; i++) draw(0.1, true)
            if (state().round.phase !== 'running' || state().round.elapsed !== 0) throw Error('Bad start')
            const startHeap = heap()
            const startMemory = runtime.memory.buffer.byteLength
            const intervals: number[] = [],
                cpu: number[] = []
            let last = await raf()
            for (let i = 0; i < 50; i++) {
                const before = performance.now()
                draw(1 / 60, true)
                const elapsed = performance.now() - before
                const next = await raf()
                if (i >= 10) {
                    intervals.push(next - last)
                    cpu.push(elapsed)
                }
                last = next
            }
            const finish = () => {
                for (let i = 0; i < 340 && !state().done; i++) draw(0.1, true)
                if (
                    !state().done ||
                    state().round.phase !== 'won' ||
                    state().round.score !== 400 ||
                    state().score !== 4 ||
                    state().hash !== multiplayer.runs[0].hash ||
                    state().standings.length !== 4 ||
                    state().standings.some((s) => s.score !== 400 || s.phase !== 'won') ||
                    document.querySelectorAll('#ranking li').length !== 4
                )
                    throw new Error('Ziel verfehlt ' + JSON.stringify(state()))
                return state()
            }
            const result = finish()
            replay()
            const repeated = finish()
            if (
                result.hash !== repeated.hash ||
                document.querySelector('aside')?.textContent !== 'Replay identisch'
            )
                throw new Error('Replay mismatch ' + JSON.stringify({ result, repeated }))
            click('reset')
            draw(0, true)
            const fresh = state()
            if (fresh.tick !== 0 || fresh.round.countdown !== 120 || fresh.round.score || fresh.done)
                throw Error('Reset failed')
            const restarted = finish()
            if (restarted.hash !== result.hash || restarted.tick !== result.tick)
                throw Error('Restart changed result')
            Object.assign(report, {
                restarted: true,
                ok: true,
                result,
                frames: intervals.length,
                frameMedianMs: percentile(intervals, 0.5),
                frameP95Ms: percentile(intervals, 0.95),
                cpuMedianMs: percentile(cpu, 0.5),
                wasmStart: startMemory,
                wasmBytes: runtime.memory.buffer.byteLength,
                heapStart: startHeap,
                heapBytes: heap(),
                viewport: [innerWidth, innerHeight],
                browser: navigator.userAgent,
            })
        }
    } catch (e) {
        report.error = String(e)
    }
    document.body.dataset.result = JSON.stringify(report)
    await fetch('/__kern_result', {
        method: 'POST',
        headers: { 'x-kern-test': new URLSearchParams(location.search).get('kern-test') ?? '' },
        body: JSON.stringify(report),
    })
}
