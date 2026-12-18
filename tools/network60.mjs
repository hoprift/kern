// Probe only loopback servers. Build the Shooter debug binary before running.
import { start } from '../../racing/server/tests/probe.mjs'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

async function measure(name, socket) {
    const samples = []
    const timeout = setTimeout(() => socket.close(), 10000)
    try {
        await once(socket, 'open')
        for (let at=0; at<32; at++) {
            const reply = once(socket, 'message', { signal: AbortSignal.timeout(2000) })
            const start = performance.now()
            socket.send(JSON.stringify({ type:'ping', at }))
            const [event] = await reply
            const elapsed = performance.now()-start
            const data = JSON.parse(event.data ?? event.toString())
            assert.equal(data.at, at)
            assert.equal(data.controls, 1)
            if (at>=2) samples.push(elapsed)
            await sleep(20)
        }
        samples.sort((a,b)=>a-b)
        console.log({ name, n:samples.length, medianMs:(samples[14]+samples[15])/2, p95Ms:samples[28] })
    } finally { clearTimeout(timeout); socket.close() }
}

const racing = await start({ closed:'loopback-test-only' })
try { await measure('Racing', await racing.connect()) }
finally { await racing.close() }

const reservation = createServer().listen(0,'127.0.0.1')
await once(reservation,'listening')
const port = reservation.address().port
reservation.close()
await once(reservation,'close')
const { WebSocket } = createRequire(resolve(import.meta.dirname,'../../racing/package.json'))('ws')
const binary = 'riptide-party' + (process.platform==='win32'?'.exe':'')
const server = spawn(resolve(import.meta.dirname,'../../shooter/backend/target/debug',binary),[],{
    env:{ ...process.env, BIND_HOST:'127.0.0.1', PORT:String(port), RIPTIDE_ORIGIN:undefined },
    stdio:'inherit',
})
try {
    for(let i=0;i<50;i++) {
        if(server.exitCode!==null) throw Error('Serverstart fehlgeschlagen')
        try { if((await fetch('http://127.0.0.1:'+port+'/health')).ok)break } catch {}
        await sleep(100)
    }
    await measure('Shooter',new WebSocket('ws://127.0.0.1:'+port+'/party-ws'))
} finally { server.kill() }
