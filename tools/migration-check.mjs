// Run via npm run test:migration so the package checks precede these read-only probes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { KERN_ABI, KERN_VERSION } from '../packages/engine-runtime/src/sdk.ts'

const dir = new URL('../.engine/sdk/',import.meta.url)
const json = file => JSON.parse(readFileSync(new URL(file,dir),'utf8'))
const probe = (script,...args) => JSON.parse(execFileSync(process.execPath,[
    fileURLToPath(new URL(script,import.meta.url)),...args
],{encoding:'utf8', windowsHide:true, timeout:120000}))
const report = new URL('migration.json',dir)
const save = data => writeFileSync(report,JSON.stringify(data,null,2)+'\n')
save({ok:false,cutover:false})
const latest=json('latest.json'), verified=json('verified.json')
assert.equal(latest.version,KERN_VERSION)
assert.equal(latest.filename,'kern-runtime-'+KERN_VERSION+'.tgz')
const integrity='sha512-'+createHash('sha512').update(readFileSync(new URL(latest.filename,dir))).digest('base64')
assert.equal(integrity,latest.integrity)
assert.equal(verified.ok,true)
assert.equal(verified.abi,KERN_ABI)
for(const field of ['version','filename','integrity']) assert.equal(verified[field],latest[field])
const {node,web}=verified
assert.deepEqual(node.basic,web.basic)
const worlds=['kern-momiji','kern-frostwerk','kern-valley']
for(const hz of [60,120]) {
    for(const scene of ['character','racing']) {
        const run=node.basic.find(row=>row.scene===scene && row.tickRate===hz)
        assert.equal(run.tick,hz*3)
        assert.match(run.hash,/^[0-9a-f]{16}$/)
    }
    for(const id of worlds) {
        const row=side=>side.maps[id].rows.find(r=>r.tickRate===hz)
        const a=row(node), b=row(web)
        assert.match(a.end,/^[0-9a-f]{16}$/)
        assert.equal(a.end,b.end)
        assert.equal(a.initial,b.initial)
        assert.ok(a.contacts>0 && a.contacts===b.contacts)
    }
}
const race=probe('racing-compare.ts','--json')
assert.equal(race.ok,true)
const timing=race.scenarios.frameRate
assert.equal(timing.engine.identical,true)
const {fixed120,oneSecondStall}=timing.sameCommands
assert.deepEqual(fixed120.map(r=>r.fps),[30,60,144])
assert.deepEqual(oneSecondStall,fixed120)
assert.ok(fixed120.every(r=>Number.isFinite(r.distanceM) && r.distanceM===fixed120[0].distanceM))
const shooter=probe('shooter-compare.mjs')
const paths=shooter.arenas.filter(r=>r.directional)
assert.equal(paths.length,16)
for(const map of ['momiji','frostwerk']) for(const side of [-1,1])
    for(const hz of [60,120]) for(const lateralScale of [0,1]) {
        const row=paths.find(r=>r.map===map && r.side===side && r.hz===hz && r.lateralScale===lateralScale)
        assert.ok(row && Number.isFinite(row.maxDeltaM) && row.maxDeltaM<=0.001)
    }
const result={ok:true,cutover:false,scope:'local-comparison-only',...latest,abi:KERN_ABI,
    environment:{node:process.version,cpu:shooter.cpu},worlds,
    racing:{fixed120,oneSecondStall,engine:timing.engine,vehicleParityVerified:false},
    shooter:{paths:paths.length,maximumM:Math.max(...paths.map(r=>r.maxDeltaM)),fullGameVerified:false}}
save(result)
console.log(JSON.stringify(result,null,2))
