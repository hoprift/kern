import type { RoundState } from './round.ts'
export function cue(previous: RoundState | undefined, row: RoundState, hz: number) {
    if (!previous || row.elapsed < previous.elapsed) return
    if (row.phase === 'won' && previous.phase !== 'won') return 'victory'
    if (row.goals > previous.goals) return 'gate'
    if (previous.phase === 'countdown' && row.phase === 'running') return 'start'
    if (row.countdown > 0 && Math.ceil(row.countdown / hz) < Math.ceil(previous.countdown / hz))
        return 'countdown'
}
