// Run with Forma's tsx loader. Only in-memory documents and tiles are used.
import { emptyWorld, applyWorldEdits } from '../../agent-threejs-os/src/worlds/schema.ts'
import { worldPack } from '../../agent-threejs-os/src/worlds/export.ts'
import { TerrainState } from '../../agent-threejs-os/src/terrain/compose.ts'
import { TileStore } from '../../agent-threejs-os/src/terrain/tiles.ts'
import { runTerrainEdit } from '../../agent-threejs-os/src/terrain/edits.ts'
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const terrain = new TerrainState(new TileStore())
let w = emptyWorld('Kern Probe', 'kern_probe')
for (const [op, args] of [
    ['terrain_generate', { size: 64, cell: 1, chunk: 16, seed: 41, preset: 'flat', water: false }],
    [
        'terrain_road',
        {
            kind: 'asphalt',
            points: [
                [-20, 0],
                [20, 0],
            ],
        },
    ],
    ['terrain_sculpt', { tool: 'hole', at: [4, 4], radius: 3, strength: 1 }],
])
    w = runTerrainEdit(w, op, args, terrain).world
const add = (coll, item) => ({ op: 'add', coll, item })
w = applyWorldEdits(w, [
    add('groups', { id: 'scaled', position: [10, 0, 10], scale: [1, 2, 1] }),
    add('colliders', {
        id: 'shear',
        parent: 'scaled',
        shape: 'box',
        position: [0, 1, 0],
        rotation: [0.5, 0, 0],
        size: [2, 2, 2],
    }),
    add('colliders', {
        id: 'cap',
        shape: 'capsule',
        position: [12, 1, 0],
        rotation: [0, 0, 0.8],
        size: [0.5, 4, 0.5],
        surface: 'custom',
    }),
    add('colliders', { id: 'manual', shape: 'box', position: [0, 1, -2], size: [6, 5, 0.2], trigger: true }),
    ...['spawn', 'checkpoint', 'goal', 'trigger'].map((kind, i) =>
        add('markers', {
            kind,
            id: kind,
            position: [0, 0, -i],
            yaw: i ? 0.35 : 0,
            ...(i ? { size: [6, 6, 0.25] } : {}),
            data: { index: i },
        })
    ),
    add('markers', { id: 'point', kind: 'checkpoint', position: [0, 0, 5] }),
    {
        op: 'set_settings',
        settings: {
            surfaces: {
                custom: { friction: 0 },
                asphalt: { friction: 0.9, rollingResistance: 0.07 },
                grass: { friction: 0, rollingResistance: 0 },
            },
        },
    },
])
const { files } = await worldPack(w, { kern: true, entries: [], approved: () => undefined, terrain })
const root = fileURLToPath(new URL('../.engine/', import.meta.url))
const out = mkdtempSync(join(root, 'fixture-'))
for (const f of files) {
    const path = join(out, f.name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, f.data)
}
writeFileSync(join(root, 'fixture.json'), JSON.stringify(out))
console.log(out)
