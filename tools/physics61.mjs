// Compare local SDK archives with identical input streams and no rendering.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root=resolve(import.meta.dirname,'..')
const maps=JSON.parse(readFileSync(join(root,'../shooter/backend/maps.json')))
async function load(version) {
    const dir=mkdtempSync(join(tmpdir(),'kern61-'))
    try {
        execFileSync('tar',['-xzf',join(root,'.engine/sdk/kern-runtime-'+version+'.tgz'),'-C',dir])
        const sdk=await import(pathToFileURL(join(dir,'package/index.js')))
        assert.equal(sdk.KERN_VERSION,version)
        return await sdk.init(readFileSync(join(dir,'package/engine_wasm_bg.wasm')))
    } finally {rmSync(dir,{recursive:true,force:true})}
}

const engines=await Promise.all(['0.13.0','0.14.0'].map(load))
const runs=10000
function drive(kern) {
    const p=new Float64Array(80)
    p[2]=40;p[12]=3
    p.set([7.5,16,65,23,12,1,0,0,0,1,0,0,0,0,1,0,0,-10,10,1,35,74,0,0,0,0,500,21],16)
    p[48]=68
    const start=performance.now()
    for(let i=0;i<runs;i++){
        p[24]=Math.sin(i*.022)
        p[27]=+(i%300<35)
        p[26]=+(i%360<12)
        p[25]=1-p[26]
        if(!kern.raceMotion(p))throw Error('raceMotion')
    }
    const ms=performance.now()-start
    assert.ok(p.every(Number.isFinite))
    return ms
}

function walk(kern,map){
    const p=new Float64Array(64),boxes=new Float64Array(map.boxes)
    p.set(map.spawns[0]);p[6]=1;p[43]=map.minZ
    p.set([1/120,0,0,0,-1,0,0,0,1],34)
    const start=performance.now()
    for(let i=0;i<runs;i++){
        p[35]=Math.floor(i/180)*1.5
        if(!kern.shooter_motion(p,boxes))throw Error('shooter_motion')
    }
    const ms=performance.now()-start
    assert.ok(p.every(Number.isFinite))
    return ms
}

console.log(process.version,process.platform,cpus()[0].model)
for(const name of ['racing',...Object.keys(maps)]){
    const times=[[],[]]
    for(let i=0;i<12;i++){
        for(const j of i%2?[1,0]:[0,1]){
            const ms=name==='racing'?drive(engines[j]):walk(engines[j],maps[name])
            if(i>=3)times[j].push(ms)
        }
    }
    console.log(name,times.map(values=>values.sort((a,b)=>a-b)[4].toFixed(3)))
}

// Fixed regression scenarios. Keep them out of the timed sections.
for(const [i,kern] of engines.entries()){
    const p=new Float64Array(64)
    p[0]=-1;p[3]=240;p[6]=1;p[34]=1/120;p[43]=-21
    assert.ok(kern.shooter_motion(p,new Float64Array([-.01,0,-4,.01,3,4])))
    const recoil=hz=>{
        const packet=new Float64Array([1,0,0,0,0,0,.02,0])
        assert.ok(kern.shooter_weapon(1,packet))
        packet[6]=1/hz
        for(let frame=0;frame<hz/2;frame++)assert.ok(kern.shooter_weapon(2,packet))
        return packet[5]
    }
    const error=Math.abs(recoil(30)-recoil(144))
    console.log({version:['0.13.0','0.14.0'][i],wallX:p[0],recoilErrorRad:error})
    if(i===1){
        assert.ok(p[0]<=-.35)
        assert.ok(error<1e-12)
    }
}
