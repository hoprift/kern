// Security headers of the game origins. The policy for the games reports first and blocks nothing,
// because shaders, WebAssembly and level data load in many ways. Enforce it once the log stays empty.

const unused = ['camera', 'geolocation', 'payment', 'usb', 'serial', 'hid', 'bluetooth', 'midi', 'display-capture']
export const permissions = unused.map((name) => name + '=()').join(', ')

/** The page without a session loads no script at all. */
export const accessPolicy =
    "default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

/** hoprift is the lobby that provides the social panel. The nonce belongs to the injected storage script. */
export function gamePolicy(hoprift, nonce) {
    return [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' ${hoprift}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "media-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self' data: blob:",
        "worker-src 'self' blob:",
        `frame-src ${hoprift}`,
        "object-src 'none'",
        "base-uri 'none'",
        `form-action 'self' ${hoprift}`,
        "frame-ancestors 'none'",
        'report-uri /hoprift/csp',
    ].join('; ')
}

/** Logs every kind of violation once. Reports come from browsers, so nothing in them is trusted. */
export function violations(game, log = console.warn, limit = 50) {
    const seen = new Set()
    return (text) => {
        let report
        try {
            report = JSON.parse(text)['csp-report']
        } catch {
            return
        }
        const word = (value) => String(value ?? '').replace(/[^\w:./-]/g, '').slice(0, 120)
        const directive = word(report?.['effective-directive'] ?? report?.['violated-directive'])
        let source = word(report?.['blocked-uri'])
        // Paths and queries could contain personal data. The origin is enough to find the cause.
        if (/^(https?|wss?):/.test(source)) source = URL.canParse(source) ? new URL(source).origin : 'invalid'
        // Extensions of the player inject their own scripts. They say nothing about the game.
        if (!directive || /^(chrome|moz|safari-web)-extension/.test(source)) return
        const entry = directive + ' ' + source
        if (seen.has(entry) || seen.size >= limit) return
        seen.add(entry)
        log(`csp ${game}: ${entry}`)
    }
}
