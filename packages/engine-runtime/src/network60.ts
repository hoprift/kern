// Compact only after the current server advertised support. JSON numbers keep
// their precision and each message remains independently decodable.
const driving = ['race','seq','axis','gas','brake','hand','nitro','fire']
const motion = ['round','seq','index','stamp','x','y','z','yaw','pitch','inputs',
    'steps','fire','aim','surface','draw','land','reload','mantle','strafe','forward',
    'emoteTime','miss','refill']

export function encodeControls(packet: Record<string, unknown>, compact: boolean): string {
    if (compact && packet.type === 'input') return JSON.stringify(['i1', ...driving.map(k => packet[k])])
    // The Rust server derives speed, crouch and movement flags from inputs.
    if (compact && packet.type === 'pose') return JSON.stringify(['p1', ...motion.map(k => packet[k])])
    return JSON.stringify(packet)
}

export function networkLink() {
    let rtt = 0, samples = 0, sent = 0, received = 0, compact = false
    const encoder = new TextEncoder()
    return {
        reset() { rtt = samples = sent = received = 0; compact = false },
        pong(ms: number, version: unknown) {
            if (!Number.isFinite(ms) || ms < 0 || ms > 30000) return rtt
            compact = version === 1
            rtt = samples++ ? rtt + (ms - rtt) * .25 : ms
            return rtt
        },
        encode(packet: Record<string, unknown>) {
            const text = encodeControls(packet, compact)
            sent += encoder.encode(text).length
            return text
        },
        receive(text: string) { received += encoder.encode(text).length },
        stats() { return { rtt, samples, sent, received, compact } },
    }
}

// Follow variation in transit time, independent of absolute clock offset.
// Slew the playback clock so a burst cannot make the rendered actor rewind.
export function playbackClock(base: number) {
    let count = 0, stamp = NaN, arrival = NaN, jitter = 0, cursor = -Infinity, previous = -Infinity
    return {
        reset() { count = 0; stamp = arrival = NaN; jitter = 0; cursor = previous = -Infinity },
        observe(at: number, now: number) {
            if (Number.isFinite(stamp)) {
                const delta = Math.min(120, Math.abs((now - arrival) - (at - stamp)))
                jitter += (delta - jitter) * (delta > jitter ? .25 : .06)
            }
            count++
            stamp = at
            arrival = now
        },
        sample(now: number) {
            // Let the first few samples establish a cadence before adapting.
            const target = now - base - (count > 6 ? Math.min(60, jitter * 1.5) : 0)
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
