import type { IncomingMessage, ServerResponse } from 'node:http'

interface Context {
    traceparent?: string
    gameId?: string
    playerId?: string
    sessionId?: string
    retry?: boolean
}

interface Outcome {
    level?: 'info' | 'warn' | 'error'
    statusCode?: number
    timeout?: boolean
    error?: unknown
}

interface Span {
    readonly traceId: string
    readonly spanId: string
    readonly parentSpanId?: string
    readonly traceparent: string
    end(result?: Outcome): void
}

export function createEmitter(
    service: string,
    options?: {
        env?: { OPS_INGEST_URL?: string; OPS_INGEST_TOKEN?: string }
        fetch?: typeof globalThis.fetch
    },
): {
    readonly enabled: boolean
    readonly dropped: number
    log(name: string, context?: Context & Outcome): void
    start(name: string, context?: Context): Span
    observe(req: IncomingMessage, res: ServerResponse, name?: string, context?: Context): Span
    flush(): Promise<void>
}
