// Four human slots, three moving and one idle to run the full 32 seconds.
import { cpus } from 'node:os'
import { loadNodeRuntime } from '../../tools/node-runtime.ts'
import { Match, neutral, pack } from '../../packages/engine-runtime/src/network.ts'

const runtime = await loadNodeRuntime()
const forward = pack({ x: 0, y: 1, actions: 0 })
const words = Uint16Array.of(forward, forward, forward, neutral)
const seq = new Uint32Array(4)
console.log(process.platform, process.version, cpus()[0].model)
for (const scene of ['racing', 'character'])
    for (const hz of [60, 120]) {
        const times = []
        let bytes = 0, compactBytes = 0
        for (let run = 0; run < 13; run++) {
            const match = new Match(runtime, scene, 4, hz)
            let base = 0
            bytes = compactBytes = 0
            const start = performance.now()
            for (let tick = 1; tick <= 32 * hz; tick++) {
                match.advance(words, seq)
                if (tick % (hz / 20) === 0) {
                    bytes += match.packet(base).byteLength
                    compactBytes += match.packet(base,true).byteLength
                    base = tick
                }
            }
            const elapsed = performance.now() - start
            if (!match.done || match.game.tick !== 32 * hz) throw Error('Incorrect duration')
            if (run >= 2) times.push(elapsed / 32)
            match.game.dispose()
        }
        console.log({
            scene,
            hz,
            msPerSecond: times.sort((a, b) => a - b)[5],
            bytesPerClientSecond: bytes / 32,
            compactBytesPerClientSecond: compactBytes / 32,
        })
    }
