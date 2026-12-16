import type { EngineRuntime } from '../../../packages/engine-runtime/src/engine-bridge.ts'
import { checkCadence } from '../../../packages/engine-runtime/src/session-check.ts'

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
    state: () => { tick: number; score: number; hash: string; done: boolean },
    replay: () => void
) {
    const report: Record<string, unknown> = { scene, ok: false }
    try {
        draw(0, true)
        await raf()
        report.firstFrameMs = +performance.now().toFixed(2)
        report.cadence = checkCadence(runtime, scene)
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
            if (state().score !== 4) throw new Error('Ziel verfehlt ' + JSON.stringify(state()))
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
        Object.assign(report, {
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
