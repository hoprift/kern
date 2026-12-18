import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const script = join(import.meta.dirname, 'kern-update.mjs')

// Keep the MCP stdout stream clean. Only fixed subcommands and revision hashes
// cross the process boundary. A server explicitly enabled for writes is required.
export async function kernStatus() {
    const { stdout } = await execute(process.execPath, [script, 'status'])
    return { ...JSON.parse(stdout), ok: true, writesEnabled: process.env.KERN_ALLOW_GAME_UPDATES === '1' }
}

export async function kernUpdate(args: Record<string, unknown>) {
    const current = await kernStatus()
    if (args.expectedRevision !== current.revision) return { ok: false, code: 'REVISION_CONFLICT' }
    if (args.action === 'rollback' && !current.previous) return { ok: false, code: 'NO_BACKUP' }
    if (args.action === 'update' && !current.target) return { ok: false, code: 'NO_RELEASE' }
    if (args.dryRun !== false) return { ...current, dryRun: true, action: args.action }
    if (!current.writesEnabled) return { ok: false, code: 'GAME_UPDATES_DISABLED' }
    const action = args.action === 'rollback' ? 'rollback' : 'update'
    try {
        await execute(process.execPath, [script, action, current.revision], { maxBuffer: 16 * 1024 * 1024 })
        return await kernStatus()
    } catch (error) {
        return { ok: false, code: 'UPDATE_FAILED', error: String(error).slice(-1200) }
    }
}
