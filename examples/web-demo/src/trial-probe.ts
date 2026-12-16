import type { RoundState } from '../../../packages/engine-runtime/src/round.ts'
import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import { checkCadence, checkRound } from '../../../packages/engine-runtime/src/session-check.ts'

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
    state: () => { tick: number; score: number; hash: string; done: boolean; round: RoundState },
    replay: () => void
) {
    const report: Record<string, unknown> = { scene, ok: false }
    try {
        draw(0, true)
        await raf()
        report.firstFrameMs = +performance.now().toFixed(2)
        report.cadence = checkCadence(runtime, scene)
        const rounds = checkRound(runtime, scene)
        if (!rounds.ok) throw Error('Round mismatch ' + JSON.stringify(rounds))
        report.rounds = rounds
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
            for (let i = 0; i < 100 && !state().done; i++) draw(0.1, true)
            if (
                !state().done ||
                state().round.phase !== 'won' ||
                state().round.score !== 400 ||
                state().score !== 4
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
