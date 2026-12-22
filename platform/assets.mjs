// Static game files. Players need a session, so shared caches must never keep a copy.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { availableParallelism } from 'node:os'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
import sirv from 'sirv'

const packed = new Set(['.webm', '.mp4', '.mp3', '.ogg', '.m4a', '.png', '.jpg', '.webp', '.avif', '.ktx2', '.woff2', '.br', '.gz'])
/** Builds put a content hash in these file or folder names. Other files keep their name between releases. */
export const hashed = (path) => /^\/assets\/(?:.*\/)?[^/]+-[\w-]{8,}\.\w+$|^\/[a-z]+-[0-9a-f]{16}\/[^?]+$/.test(path)

export function serveFiles(dir) {
    const files = sirv(dir, { extensions: [], single: false, etag: true, brotli: true })
    return (path, req, res) => {
        // Set before sirv runs, so that 304 responses carry it as well.
        res.setHeader('Cache-Control', hashed(path) ? 'private, max-age=31536000, immutable' : 'private, no-cache')
        res.setHeader('Vary', 'Accept-Encoding')
        files(req, res, () => {
            res.setHeader('Cache-Control', 'no-store')
            res.writeHead(404).end()
        })
    }
}

/** Write a .br file next to everything that gets at least 10% smaller. */
export async function compress(dir) {
    const queue = readdirSync(dir, { recursive: true })
        .map((name) => join(dir, name))
        .filter((file) => !packed.has(extname(file)) && extname(file) !== '.html' && statSync(file).isFile())
    const total = { files: 0, before: 0, after: 0 }
    const pack = promisify(brotliCompress)
    async function work() {
        for (let file; (file = queue.pop()); ) {
            const data = readFileSync(file)
            // Racing already packs its courses with a higher quality.
            if (data.length < 1024 || existsSync(file + '.br')) continue
            const params = { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: data.length }
            const small = await pack(data, { params })
            if (small.length > data.length * 0.9) continue
            writeFileSync(file + '.br', small)
            total.files++
            total.before += data.length
            total.after += small.length
        }
    }
    await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, work))
    return total
}

// Release images run this once: node platform/assets.mjs <dist> [...]
if (import.meta.main)
    for (const dir of process.argv.slice(2)) {
        if (!existsSync(join(dir, 'index.html'))) throw Error('No build in ' + dir)
        const { files, before, after } = await compress(resolve(dir))
        console.log(`${dir}: ${files} files, ${(before / 1e6).toFixed(1)} MB to ${(after / 1e6).toFixed(1)} MB`)
    }
