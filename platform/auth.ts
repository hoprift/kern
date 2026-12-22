import { createServer } from 'node:http'
import { betterAuth } from 'better-auth'
import { toNodeHandler } from 'better-auth/node'
import { getMigrations } from 'better-auth/db/migration'
import { jwt } from 'better-auth/plugins'
import { Pool } from 'pg'

const env = process.env
const render = env.RENDER === 'true'
const host = render ? '0.0.0.0' : '127.0.0.1'
const port = render ? Number(env.PORT ?? '10000') : 5190
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT')
const origin = env.HOPRIFT_ORIGIN!
if (!origin || !env.DATABASE_URL || !env.BETTER_AUTH_SECRET) throw Error('Hoprift configuration missing')
const database = new Pool({ connectionString: env.DATABASE_URL })
// Without a listener, a database restart would end this process through an idle connection.
database.on('error', (error) => console.error('Database connection lost:', error.message))
const providers = ['google', 'github', 'discord'].flatMap((name) => {
    const clientId = env[name.toUpperCase() + '_CLIENT_ID']
    const clientSecret = env[name.toUpperCase() + '_CLIENT_SECRET']
    return clientId && clientSecret ? [[name, { clientId, clientSecret }]] : []
})
const auth = betterAuth({
    appName: 'Hoprift',
    database,
    baseURL: origin,
    trustedOrigins: [origin],
    secret: env.BETTER_AUTH_SECRET,
    advanced: { cookiePrefix: 'hoprift' },
    emailAndPassword: { enabled: true, minPasswordLength: 10, revokeSessionsOnPasswordReset: true },
    socialProviders: Object.fromEntries(providers),
    rateLimit: {
        enabled: true,
        storage: 'database',
        window: 60,
        max: 100,
        customRules: {
            '/sign-in/email': { window: 60, max: 3 },
            '/sign-up/email': { window: 60, max: 3 },
            '/change-password': { window: 60, max: 3 },
        },
    },
    plugins: [
        jwt({
            jwks: { keyPairConfig: { alg: 'RS256' } },
            jwt: {
                issuer: origin,
                audience: 'hoprift-api',
                expirationTime: '5m',
                definePayload: ({ session }) => ({ sid: session.id }),
            },
        }),
    ],
})
// Better Auth creates its signing key on the first token request and checks for it without a lock.
// Parallel first requests would each store a key, and the API rejects those it has not fetched yet.
// The lock also covers migrations, so several instances can start on an empty database.
const lock = await database.connect()
try {
    await lock.query("SELECT pg_advisory_lock(hashtext('hoprift-auth-start'))")
    // Production migrates in a separate step, so that this service needs no right to change tables.
    if (env.MIGRATIONS !== 'separate') await (await getMigrations(auth.options)).runMigrations()
    if (process.argv[2] === 'migrate') process.exit()
    // Signing creates a missing key and fails here if BETTER_AUTH_SECRET cannot open the stored one.
    await auth.api.signJWT({ body: { payload: { sub: 'startup' } } })
} finally {
    // Closing the connection releases the lock, even after an error.
    lock.release(true)
}
async function ready() {
    const probe = database.query('SELECT 1 FROM jwks LIMIT 1').then(({ rowCount }) => rowCount === 1)
    const late = new Promise<false>((resolve) => setTimeout(resolve, 2000, false).unref())
    return Promise.race([probe, late]).catch(() => false)
}
const handler = toNodeHandler(auth)
createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.url === '/healthz') return res.end('ok')
    if (req.url === '/readyz') return void ready().then((ok) => res.writeHead(ok ? 200 : 503).end())
    if (req.url === '/api/auth/providers') {
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify(providers.map((p) => p[0])))
    }
    return handler(req, res)
}).listen(port, host, () => console.log(`Better Auth ready on ${host}:${port}`))
