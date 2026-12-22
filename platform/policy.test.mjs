import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gamePolicy, violations } from './policy.mjs'

test('only the lobby and the nonce extend the own origin', () => {
    const policy = gamePolicy('https://hoprift.com', 'abc')
    assert.match(policy, /script-src 'self' 'nonce-abc' 'wasm-unsafe-eval' https:\/\/hoprift\.com;/)
    assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/)
    assert.doesNotMatch(policy, /\*/)
})
test('reports are logged once, bounded and without paths', () => {
    const lines = []
    const report = violations('apex', (line) => lines.push(line), 2)
    const send = (directive, uri) => report(JSON.stringify({ 'csp-report': { 'effective-directive': directive, 'blocked-uri': uri } }))
    send('img-src', 'https://example.com/private?user=1')
    send('img-src', 'https://example.com/other')
    send('script-src', 'chrome-extension://abc/x.js')
    send('script-src\nforged', 'inline')
    send('font-src', 'data')
    report('no json')
    report('{}')
    assert.deepEqual(lines, ['csp apex: img-src https://example.com', 'csp apex: script-srcforged inline'])
})
