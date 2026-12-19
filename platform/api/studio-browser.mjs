import { createRequire } from 'node:module'
import { resolve, sep, extname } from 'node:path'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const studio = 'https://studio.hoprift.ahsmus.com'
const landing = 'https://hoprift.ahsmus.com'
const roots = new Map([
    [studio, resolve('../../../Studio/dist')],
    [landing, resolve('../../../hoprift/dist')],
    ['https://preview.hoprift.ahsmus.com', resolve('../../../Studio/dist-player')],
])
const { chromium } = createRequire(resolve('../../../Studio/package.json'))('playwright-core')

export async function testBrowser(base, token, call) {
    const browser = await chromium.launch(
        process.env.BRAVE_PATH ? { executablePath: process.env.BRAVE_PATH } : { channel: 'msedge' }
    )
    try {
        const page = await browser.newPage({ serviceWorkers: 'block' })
        page.setDefaultTimeout(15000)
        const errors = [],
            traffic = []
        page.on('pageerror', (error) => errors.push(error.message))
        // Intercept every origin. Only the local Rust process receives API requests.
        await page.route('**/*', async (route) => {
            const req = route.request()
            const { origin, pathname, search } = new URL(req.url())
            const root = roots.get(origin)
            if (!root) return route.abort()
            if (origin === landing && pathname === '/api/auth/token')
                return route.fulfill({ json: { token } })
            if (origin === landing && pathname.startsWith('/api/')) {
                const res = await fetch(base + pathname + search, {
                    method: req.method(),
                    redirect: 'error',
                    headers: {
                        authorization: req.headers().authorization || '',
                        'content-type': 'application/json',
                    },
                    body: req.postData() ?? undefined,
                })
                traffic.push([req.method(), pathname, res.status])
                return route.fulfill({
                    status: res.status,
                    contentType: 'application/json',
                    body: await res.text(),
                })
            }
            const file = resolve(
                root,
                pathname === '/' || pathname.startsWith('/project/') ? 'index.html' : pathname.slice(1)
            )
            if (!file.startsWith(root + sep)) return route.abort()
            const body = await readFile(file).catch(() => null)
            if (!body) return route.fulfill({ status: 404 })
            const mime = {
                '.wasm': 'application/wasm',
                '.js': 'application/javascript',
                '.html': 'text/html',
                '.css': 'text/css',
                '.json': 'application/json',
                '.woff2': 'font/woff2',
                '.svg': 'image/svg+xml',
            }
            return route.fulfill({ body, contentType: mime[extname(file)] || 'application/octet-stream' })
        })
        try {
            await page.goto(studio)
            const click = (name) => page.getByRole('button', { name }).first().click()
            await click('Try Switchback')
            const player = page.frameLocator('iframe[title="Kern preview"]')
            const ready = (seconds) => player.getByText(seconds + 's · 0 / 3').waitFor()
            await ready(60)
            const id = new URL(page.url()).pathname.split('/').pop()
            await click('Settings')
            await page.getByText('90', { exact: true }).click()
            await click('Save changes')
            await ready(90)
            await click('History')
            await click('Restore version 1')
            await ready(60)
            await page.reload()
            await ready(60)
            const path = '/api/studio/projects/' + id
            const { versions } = await call(token, path + '/versions')
            assert.deepEqual(
                versions.map((v) => [v.version, v.project.definition.seconds]),
                [
                    [3, 60],
                    [2, 90],
                    [1, 60],
                ]
            )
            assert.deepEqual(versions[0].project.definition, versions[2].project.definition)
            for (const v of versions) assert.equal(v.project.manifest.sdk, '1.2.0')
            assert.deepEqual(
                traffic.filter(([method]) => method !== 'GET'),
                [
                    ['POST', '/api/studio/projects', 200],
                    ['PUT', path, 200],
                    ['POST', path + '/restore', 200],
                ]
            )
            assert.deepEqual(errors, [])
            console.log('Edge: Studio + Landing bridge + Rust + Switchback 60 -> 90 -> 60 + reload passed')
        } catch (error) {
            console.error(traffic, errors, await page.locator('body').innerText())
            throw error
        }
    } finally {
        await browser.close()
    }
}
