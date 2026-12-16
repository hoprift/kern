// Local production trial pages and game sockets, with no Vite dependency at runtime.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { attachRooms } from './rooms.ts'

const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.glb': 'model/gltf-binary',
    '.wasm': 'application/wasm',
}
export async function localServer(port = 5190) {
    const server = createServer(async (req, res) => {
        const path = req.url.split('?')[0]
        if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
        if (path === '/') return res.writeHead(302, { Location: '/sprint.html?net' }).end()
        if (!/^\/(sprint\.html|parcours\.html|assets\/[\w.-]+\.(js|css|wasm|glb))$/.test(path))
            return res.writeHead(404).end()
        try {
            const data = await readFile(new URL('./dist' + path, import.meta.url))
            res.writeHead(200, {
                'Content-Type': mime[extname(path)],
                'Cache-Control': 'no-store',
                'Cross-Origin-Opener-Policy': 'same-origin',
                'Cross-Origin-Embedder-Policy': 'require-corp',
            })
            res.end(data)
        } catch {
            res.writeHead(404).end('Build fehlt. Bitte npm run build ausführen.')
        }
    })
    await attachRooms(server)
    await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve))
    return server
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const server = await localServer(Number(process.argv[2] ?? 5190))
    console.log('Kern · http://127.0.0.1:' + server.address().port + '/sprint.html?net')
}
