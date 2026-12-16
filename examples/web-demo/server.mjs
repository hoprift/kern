// Local production trial pages and game sockets, with no Vite dependency at runtime.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { SQLiteRooms } from './room-store.ts'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { attachRooms } from './rooms.ts'

const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.glb': 'model/gltf-binary',
    '.wasm': 'application/wasm',
}
export async function localServer(
    port = 5190,
    database = process.env.KERN_ROOM_DB ??
        (port === 0
            ? ':memory:'
            : fileURLToPath(new URL('../../.engine/rooms-' + port + '.sqlite', import.meta.url)))
) {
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
    const store = new SQLiteRooms(database)
    const stop = await attachRooms(server, store)
    server.shutdown = () => {
        stop()
        server.close()
    }
    await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve))
    return server
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const server = await localServer(Number(process.argv[2] ?? 5190))
    process.once('SIGINT', server.shutdown)
    process.once('SIGTERM', server.shutdown)
    process.on('message', (message) => {
        if (message === 'shutdown') {
            server.shutdown()
            process.disconnect()
        }
    })
    process.send?.({ port: server.address().port })
    console.log('Kern · http://127.0.0.1:' + server.address().port + '/sprint.html?net')
}
