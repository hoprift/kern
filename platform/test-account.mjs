import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

export const origin = 'http://127.0.0.1:5189'
export const run = randomUUID()
const password = randomUUID()
export async function call(
    path,
    auth = '',
    body = undefined,
    status = 200,
    method = body === undefined ? 'GET' : 'POST',
    retry = true
) {
    const r = await fetch(path.startsWith('/internal/') ? 'http://127.0.0.1:5191' + path : origin + path, {
        method,
        headers: {
            origin,
            ...(auth.startsWith('hoprift.')
                ? { cookie: auth }
                : auth
                  ? { authorization: 'Bearer ' + auth }
                  : {}),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: JSON.stringify(body),
    })
    if (retry && r.status === 429 && path === '/api/auth/sign-up/email') {
        const seconds = Number(r.headers.get('retry-after')) || 60
        console.log('Registration rate limit, waiting for the next window')
        await new Promise(resolve => setTimeout(resolve, (seconds + 1) * 1000))
        return call(path, auth, body, status, method, false)
    }
    if (r.status !== status) {
        console.error(path, r.status, (await r.text()).slice(0, 100))
        throw Error('expected ' + status)
    }
    return r
}
export async function account(n) {
    const res = await call('/api/auth/sign-up/email', '', {
        email: n + run + '@example.com',
        name: n,
        password,
    })
    const cookie = res.headers
        .getSetCookie()
        .map((s) => s.split(';')[0])
        .join('; ')
    const { token } = await (await call('/api/auth/token', cookie)).json()
    const me = await (await call('/api/me', token)).json()
    return { cookie, token, me }
}
