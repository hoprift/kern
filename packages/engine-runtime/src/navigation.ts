import type {Vec3} from './forma/package.ts'

/** Forma navmesh.json. The room graph in nav.json is a different format. */
export interface FormaCells {
    format: 'forma.nav.cells.1'
    cell: number
    centers: Vec3[]
    neighbors: number[][]
}

const point = (p: Vec3) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2])

/** Index once per world. Reuse the search buffers across NPCs and decisions. */
export function createNavigation(graph: FormaCells) {
    if (graph?.format !== 'forma.nav.cells.1' || !Number.isFinite(graph.cell) || graph.cell <= 0 ||
        !Array.isArray(graph.centers) || !Array.isArray(graph.neighbors)) throw Error('NAV_FORMAT')
    const {centers, neighbors, cell} = graph
    const n = centers.length
    if (n > 240000 || n !== neighbors.length) throw Error('NAV_SIZE')
    const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < n
    const key = (x: number, z: number) => x + ',' + z
    const columns = new Map<string, number>()
    const below = new Int32Array(n)
    const points: Vec3[] = []
    const links: number[][] = []
    for (let i=0; i<n; i++) {
        const p = centers[i], row = neighbors[i]
        if (!point(p) || !Array.isArray(row) || row.length > 64 ||
            new Set(row).size !== row.length || row.some(j => !valid(j) || j === i)) throw Error('NAV_CELL')
        const k = key(Math.floor(p[0]/cell), Math.floor(p[2]/cell))
        below[i] = columns.get(k) ?? -1
        columns.set(k, i)
        points.push([...p])
        links.push([...row])
    }
    for (let i=0; i<n; i++)
        for (const j of links[i]) if (!links[j]?.includes(i)) throw Error('NAV_EDGE')

    function nearest(p: Vec3, maxRise = 0.5) {
        if (!point(p) || !Number.isFinite(maxRise) || maxRise < 0) throw Error('NAV_QUERY')
        let best = -1, limit = 1.6*cell
        const x = Math.floor(p[0]/cell), z = Math.floor(p[2]/cell)
        for (let dx=-2; dx<=2; dx++) for (let dz=-2; dz<=2; dz++) {
            for (let i=columns.get(key(x+dx,z+dz)) ?? -1; i>=0; i=below[i]) {
                if (Math.abs(points[i][1]-p[1]) > maxRise) continue
                const d = distance(p, points[i])
                if (d < limit || (d === limit && i < best)) { limit=d; best=i }
            }
        }
        return best
    }

    // Indexed A* heap. Each cell has at most one entry even on a decrease-key.
    const heap = new Int32Array(n), index = new Int32Array(n), parent = new Int32Array(n)
    const cost = new Float64Array(n), priority = new Float64Array(n), seen = new Uint32Array(n)
    let stamp = 0
    const before = (a: number,b: number) => priority[a] < priority[b] || (priority[a] === priority[b] && a < b)
    function put(i: number,id: number) { heap[i]=id; index[id]=i }
    function route(from: number, goal: number, blocked?: ReadonlySet<number>): number[] {
        if (!valid(from) || !valid(goal)) throw Error('NAV_ID')
        if (blocked?.has(from) || blocked?.has(goal)) return []
        if (++stamp > 0xffffffff) { seen.fill(0); stamp=1 }
        let count = 0
        function visit(id: number, via: number, g: number) {
            let i = seen[id] === stamp ? index[id] : count++
            cost[id]=g
            priority[id]=g + distance(points[id], points[goal])
            parent[id]=via
            seen[id]=stamp
            while (i > 0) {
                const up = (i-1) >> 1
                if (!before(id,heap[up])) break
                put(i,heap[up])
                i=up
            }
            put(i,id)
        }
        visit(from,-1,0)
        while (count) {
            const id = heap[0]
            if (id === goal) {
                const path: number[] = []
                for (let i=id; i>=0; i=parent[i]) path.push(i)
                return path.reverse()
            }
            index[id]=-1
            const last = heap[--count]
            if (count) {
                let i=0
                while (2*i+1 < count) {
                    let child=2*i+1
                    if (child+1 < count && before(heap[child+1],heap[child])) child++
                    if (!before(heap[child],last)) break
                    put(i,heap[child])
                    i=child
                }
                put(i,last)
            }
            for (const j of links[id]) {
                if (blocked?.has(j)) continue
                const g = cost[id]+distance(points[id], points[j])
                if (seen[j] !== stamp || (index[j] >= 0 && g < cost[j])) visit(j,id,g)
            }
        }
        return []
    }
    function center(id: number): Vec3 {
        if (!valid(id)) throw Error('NAV_ID')
        return [...points[id]]
    }
    return {nearest, route, center}
}

export type Navigation = ReturnType<typeof createNavigation>
export interface NpcRequest {
    at: number
    home: number
    patrol?: readonly number[]
    cursor?: number
    visibleEnemy?: number
    heard?: number
    retreat?: boolean
    attackRange?: number
    blocked?: ReadonlySet<number>
}

/** Stateless decisions only. The caller supplies perception and persists the cursor.
 * Actual movement and attacks stay in the simulation. */
export function planNpc(nav: Navigation, request: NpcRequest) {
    const {at,home,patrol=[],visibleEnemy,heard,attackRange=0,blocked} = request
    let cursor = request.cursor ?? 0
    if (!Number.isSafeInteger(cursor) || cursor < 0 || !Number.isFinite(attackRange) || attackRange < 0)
        throw Error('NPC_REQUEST')
    const origin = nav.center(at)
    let task: 'return'|'patrol'|'retreat'|'attack'|'chase'|'investigate' = 'return'
    let goal = home
    if (request.retreat) task='retreat'
    else if (visibleEnemy !== undefined) {
        if (distance(origin,nav.center(visibleEnemy)) <= attackRange) {
            task='attack'
            goal=at
        } else {
            task='chase'
            goal=visibleEnemy
        }
    } else if (heard !== undefined) {
        task='investigate'
        goal=heard
    } else if (patrol.length) {
        task='patrol'
        cursor %= patrol.length
        if (at === patrol[cursor]) cursor=(cursor+1)%patrol.length
        goal=patrol[cursor]
    }
    const path = nav.route(at,goal,blocked)
    const status = !path.length ? 'blocked' : path.length === 1 ? 'arrived' : 'moving'
    return {task, status, goal, cursor, path, next: path.length > 1 ? nav.center(path[1]) : null}
}
