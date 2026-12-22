import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

/** Start a private game server. Resolves with its origin once it prints the ready line. */
export function startParty(command, args, { ready, line, ...options }) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { windowsHide: true, ...options, stdio: ['ignore', 'pipe', 'inherit'] })
        const kill = () => child.kill()
        process.on('exit', kill)
        const done = new Promise((finish) => {
            child.once('error', (error) => finish(error.message))
            child.once('close', (code, signal) => finish('exit ' + (signal ?? code)))
        }).finally(() => process.off('exit', kill))
        done.then((reason) => reject(Error(reason)))
        createInterface({ input: child.stdout }).on('line', (text) => {
            const port = ready.exec(text)?.[1]
            if (port) resolve({ origin: 'http://127.0.0.1:' + port, done, stop: kill })
            else line?.(text)
        })
    })
}

/**
 * Keep one game server running without affecting the others. The gateway reads `origin` for
 * each request. It is null while the server is down, which clients see as a temporary 503.
 */
export function supervise(name, launch, { delay = 1000, maximum = 30000, stable = 60000, started } = {}) {
    const upstream = { name, origin: null, restarts: 0, stop }
    let wait = delay
    let current, timer
    let stopped = false
    async function run() {
        const since = Date.now()
        try {
            current = await launch()
            if (stopped) return current.stop?.()
            upstream.origin = current.origin
            started?.(upstream)
            started = undefined
            console.error(name + ' ended: ' + (await current.done))
        } catch (error) {
            console.error(name + ' failed to start: ' + error.message)
        }
        upstream.origin = null
        if (stopped) return
        if (Date.now() - since > stable) wait = delay
        timer = setTimeout(run, wait)
        wait = Math.min(wait * 2, maximum)
        upstream.restarts++
    }
    function stop() {
        stopped = true
        clearTimeout(timer)
        current?.stop?.()
    }
    void run()
    return upstream
}
