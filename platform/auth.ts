import { createServer } from 'node:http'
import { betterAuth } from 'better-auth'
import { toNodeHandler } from 'better-auth/node'
import { getMigrations } from 'better-auth/db/migration'
import { jwt } from 'better-auth/plugins'
import { Pool } from 'pg'

const env = process.env
const origin = env.HOPRIFT_ORIGIN!
if (!origin || !env.DATABASE_URL || !env.BETTER_AUTH_SECRET) throw Error('Hoprift configuration missing')
const database = new Pool({ connectionString: env.DATABASE_URL })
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
    rateLimit: { enabled: true, window: 60, max: 100 },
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
const plan = await getMigrations(auth.options)
await plan.runMigrations()
const handler = toNodeHandler(auth)
createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.url === '/api/auth/providers') {
        res.setHeader('Content-Type', 'application/json')
        return res.end(JSON.stringify(providers.map((p) => p[0])))
    }
    return handler(req, res)
}).listen(5190, '127.0.0.1', () => console.log('Better Auth ready'))
