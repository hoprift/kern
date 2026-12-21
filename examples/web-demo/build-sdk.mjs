import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
    mkdirSync,
    mkdtempSync,
    copyFileSync,
    readFileSync,
    writeFileSync,
    readdirSync,
    rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const output = resolve('../../.engine/sdk')
mkdirSync(output, { recursive: true })
const folder = mkdtempSync(join(output, 'build-'))
const write = (name, body) => writeFileSync(join(folder, name), body)
const json = (name, data) => write(name, JSON.stringify(data, null, 2) + '\n')
try {
    execFileSync(
        process.execPath,
        ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.sdk.json', '--outDir', folder],
        { stdio: 'inherit' }
    )
    // Make declaration imports resolvable in NodeNext as well as browser bundlers.
    for (const name of readdirSync(folder, { recursive: true }).filter((n) => n.endsWith('.d.ts'))) {
        const body = readFileSync(join(folder, name), 'utf8')
        write(
            name,
            body
                .replaceAll('@engine-wasm', './engine_wasm.js')
                .replace(/(['"])(\.\.?\/[^'"]+)\.ts\1/g, '$1$2.js$1')
        )
    }
    for (const name of ['engine_wasm.js', 'engine_wasm_bg.wasm', 'engine_wasm.d.ts'])
        copyFileSync(join('../../crates/engine-wasm/pkg', name), join(folder, name))
    write(
        'index.js',
        `import * as wasm from './engine_wasm.js'
import {createKern} from './sdk.js'
export {parseGame,USE,ATTACK,planGame,generateGame} from './sdk.js'
export {teamModes,fixedView,bindZones,movementConfig,GRIP_ACTION,PROGRESSION_ACTION,capabilities,blueprintSchema,inspectBlueprint,blueprintFromPrompt,fetchWasm,campBlueprint,rigFromPreset} from './sdk.js'
export * from './bag.js'
export * from './systems.js'
export * from './components.js'
export * from './terrain-traversal.js'
export * from './mechanics.js'
export * from './adaptive.js'
export * from './balance.js'
export * from './npc-mind.js'
export * from './missions.js'
export * from './motion-layers.js'
export * from './material-reactions.js'
export * from './shooter-traversal.js'
export * from './race-action.js'
export * from './building.js'
export * from './targeting.js'
export * from './playability.js'
export * from './race-events.js'
export * from './shooter-tools.js'
export * from './navigation.js'
export * from './replication.js'
export * from './client.js'
export * from './style.js'
export * from './lagoon.js'
export * from './landscape.js'
export {graphicsProfile,detailCount,frameBudget,presentationClock,framePacer,detailScale,shadowClock,effectPool,roomResponse,soundPath,surfaceEffect} from './sdk.js'
export {encodeControls,networkLink,playbackClock,retryDelay,correctionWeight} from './sdk.js'
export {bindSimulation,directionalInput,directionalProfile,fixedInput,CHARACTER_ACTION} from './sdk.js'
export {terrainMaterial,loadForma,KERN_ABI,KERN_VERSION,TRANSFORM_STRIDE,RESPAWN,RESTART,ACTION_HANDBRAKE} from './sdk.js'
export const init = source => createKern(wasm, source)
`
    )
    write(
        'index.d.ts',
        `/// <reference lib="esnext.disposable" />
export type {FormaPin,Material,Profile,Agent,GroundQueries,Kern,GameSession,SceneOptions,Input,Snapshot,WorldSource,Zone,GameEvent,Role,RoundRules,Standing,RoundState,TrackLayout} from './sdk.js'
export type {SimulationOptions,TickHandler,ShadowOptions,MissionOptions,Blueprint,Inventory,Experience,MatchRules,Contacts} from './sdk.js'
export type {GameDefinition,GameObject,Trigger,Enemy,Weapon,Combat,GamePlan,GameReport,GameAttempt,Playtest} from './sdk.js'
export {parseGame,USE,ATTACK,planGame,generateGame} from './sdk.js'
export {teamModes,fixedView,bindZones,movementConfig,GRIP_ACTION,PROGRESSION_ACTION,capabilities,blueprintSchema,inspectBlueprint,blueprintFromPrompt,fetchWasm,campBlueprint,rigFromPreset} from './sdk.js'
export type {CameraRig,RigOptions,CameraSubject,CameraInput,CameraPose} from './sdk.js'
export * from './bag.js'
export * from './systems.js'
export * from './components.js'
export * from './terrain-traversal.js'
export * from './mechanics.js'
export * from './adaptive.js'
export * from './balance.js'
export * from './npc-mind.js'
export * from './missions.js'
export * from './motion-layers.js'
export * from './material-reactions.js'
export * from './shooter-traversal.js'
export * from './race-action.js'
export * from './building.js'
export * from './targeting.js'
export * from './playability.js'
export * from './race-events.js'
export * from './shooter-tools.js'
export * from './navigation.js'
export * from './replication.js'
export * from './client.js'
export * from './style.js'
export * from './lagoon.js'
export * from './landscape.js'
export {graphicsProfile,detailCount,frameBudget,presentationClock,framePacer,detailScale,shadowClock,effectPool,roomResponse,soundPath,surfaceEffect} from './sdk.js'
export {encodeControls,networkLink,playbackClock,retryDelay,correctionWeight} from './sdk.js'
export {bindSimulation,directionalInput,directionalProfile,fixedInput,CHARACTER_ACTION} from './sdk.js'
export {terrainMaterial,loadForma,KERN_ABI,KERN_VERSION,TRANSFORM_STRIDE,RESPAWN,RESTART,ACTION_HANDBRAKE} from './sdk.js'
export declare function init(source?:BufferSource):Promise<import('./sdk.js').Kern>
`
    )
    json('package.json', { type: 'module' })
    const api = await import(pathToFileURL(join(folder, 'index.js')).href)
    const kern = await api.init(readFileSync(join(folder, 'engine_wasm_bg.wasm')))
    for (const scene of ['character', 'racing']) {
        const game = kern.open({ scene })
        try {
            game.start()
            game.frame(1 / 60)
            if (game.tick !== 1) throw Error('SDK smoke test failed for ' + scene)
        } finally {
            game.dispose()
        }
    }
    const version = api.KERN_VERSION
    json('package.json', {
        name: '@kern/runtime',
        version,
        private: true,
        type: 'module',
        exports: { '.': { types: './index.d.ts', import: './index.js' }, './wasm': './engine_wasm_bg.wasm' },
    })
    copyFileSync('../../docs/sdk.md', join(folder, 'README.md'))
    // Ship the matching native subset in the same integrity-locked archive.
    mkdirSync(join(folder, 'native'))
    mkdirSync(join(folder, 'native/offline'))
    const offline = readdirSync('../../crates/engine-core/src/offline').filter(name=>name.endsWith('.rs'))
    for (const name of ['shooter_motion.rs','shooter_weapon.rs','road.rs','race.rs','traffic.rs',...offline.map(name=>'offline/'+name)]) {
        write('native/' + name, readFileSync('../../crates/engine-core/src/' + name, 'utf8').replaceAll('\r\n', '\n'))
    }
    const files = {}
    for (const name of readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) =>
        e.isFile()
    )) {
        const path = join(name.parentPath, name.name)
        files[path.slice(folder.length + 1).replaceAll('\\', '/')] = createHash('sha256')
            .update(readFileSync(path))
            .digest('hex')
    }
    json('manifest.json', { version, abi: api.KERN_ABI, files })
    const [packed] = JSON.parse(
        execFileSync(
            process.execPath,
            [
                process.env.npm_execpath,
                'pack',
                '--json',
                '--offline',
                '--ignore-scripts',
                '--pack-destination',
                output,
            ],
            { cwd: folder, encoding: 'utf8' }
        )
    )
    writeFileSync(
        join(output, 'latest.json'),
        JSON.stringify({ version, filename: packed.filename, integrity: packed.integrity }) + '\n'
    )
    console.log(
        JSON.stringify({
            version,
            archive: join(output, packed.filename),
            bytes: packed.size,
            integrity: packed.integrity,
        })
    )
} finally {
    rmSync(folder, { recursive: true, force: true })
}
