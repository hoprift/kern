// Compact only after the current server advertised support. JSON numbers keep
// their precision and each message remains independently decodable.
const driving = ['race','seq','axis','gas','brake','hand','nitro','fire']
const motion = ['round','seq','index','stamp','x','y','z','yaw','pitch','inputs',
    'steps','fire','aim','surface','draw','land','reload','mantle','strafe','forward',
    'emoteTime','miss','refill']

// Each packet starts with a complete input. A lone dt repeats the last
// controls in this packet only. No time, angle or aim value is quantized.
function packedInputs(rows: unknown) {
    if (!Array.isArray(rows) || rows.length > 24) return
    const out: (number | number[])[] = []
    let last = -1, yaw = 0, aim = 0
    for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 9 || !row.every(Number.isFinite)) return
        const [dt,y,a,x,z,jump,duck,slide,silent] = row
        if (![x,z].every(v => v === -1 || v === 0 || v === 1) ||
            ![jump,duck,slide,silent].every(v => v === 0 || v === 1)) return
        const mask = x + 1 + 3 * (z + 1) + 9 * (jump + 2 * duck + 4 * slide + 8 * silent)
        out.push(mask === last && yaw === y && aim === a ? dt : [dt,y,a,mask])
        last = mask; yaw = y; aim = a
    }
    return out
}

export function encodeControls(packet: Record<string, unknown>, compact: boolean, packed = false): string {
    if (compact && packet.type === 'input') return JSON.stringify(['i1', ...driving.map(k => packet[k])])
    // The Rust server derives speed, crouch and movement flags from inputs.
    if (compact && packet.type === 'pose') {
        const inputs = packed ? packedInputs(packet.inputs) : undefined
        return JSON.stringify([inputs ? 'p2' : 'p1', ...motion.map(k => k === 'inputs' && inputs ? inputs : packet[k])])
    }
    return JSON.stringify(packet)
}

export function networkLink() {
    let rtt = 0, samples = 0, sent = 0, received = 0, compact = false, packed = false
    const encoder = new TextEncoder()
    return {
        reset() { rtt = samples = sent = received = 0; compact = packed = false },
        pong(ms: number, version: unknown, packedInputs?: unknown) {
            if (!Number.isFinite(ms) || ms < 0 || ms > 30000) return rtt
            compact = version === 1
            packed = compact && packedInputs === true
            rtt = samples++ ? rtt + (ms - rtt) * .25 : ms
            return rtt
        },
        encode(packet: Record<string, unknown>) {
            const text = encodeControls(packet, compact, packed)
            sent += encoder.encode(text).length
            return text
        },
        receive(text: string) { received += encoder.encode(text).length },
        stats() { return { rtt, samples, sent, received, compact } },
    }
}

// Follow variation in transit time, independent of absolute clock offset.
// Slew the playback clock so a burst cannot make the rendered actor rewind.
export function playbackClock(base: number, advance = 0) {
    const lead = Number.isFinite(advance) ? Math.max(0, Math.min(advance, base / 3)) : 0
    let count = 0, stamp = NaN, arrival = NaN, jitter = 0, cursor = -Infinity, previous = -Infinity
    return {
        reset() { count = 0; stamp = arrival = NaN; jitter = 0; cursor = previous = -Infinity },
        observe(at: number, now: number) {
            if (!Number.isFinite(at) || !Number.isFinite(now) || at <= stamp || now < arrival) return
            if (Number.isFinite(stamp)) {
                const delta = Math.min(120, Math.abs((now - arrival) - (at - stamp)))
                jitter += (delta - jitter) * (delta > jitter ? .25 : .06)
            }
            count++
            stamp = at
            arrival = now
        },
        sample(now: number) {
            if (!Number.isFinite(now)) return Number.isFinite(cursor) ? cursor : 0
            // Let the first few samples establish a cadence before adapting.
            // Spend less time in the buffer only after a stable warm-up.
            // Transit variation quickly removes the lead, then adds headroom.
            const saved = count > 6 ? Math.max(0, lead - jitter * 2) : 0
            const target = now - base + saved - (count > 6 ? Math.min(60, jitter * 1.5) : 0)
            if (Number.isFinite(previous)) {
                const step = Math.max(0, now - previous)
                cursor = Math.max(cursor + step * .7, Math.min(cursor + step * 1.15, target))
            } else cursor = target
            previous = Math.max(previous, now)
            return cursor
        },
    }
}

// Retry quickly after a single disconnect, spread subsequent retries over time.
export function retryDelay(attempt: number, random = Math.random()) {
    return Math.round(Math.min(1800, 180 * 2 ** Math.min(5, Math.max(0, attempt))) * (.85 + .3 * random))
}

export function correctionWeight(dt: number, error: number, limit: number) {
    return Math.exp(-Math.max(0, dt) * (16 + 16 * Math.min(1, Math.abs(error) / limit)))
}
