// Run from the repository root with the local Playground on port 5173.
import {spawnSync,execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {cpus,platform,release} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {report} from './release-report.ts'

// Recompute each gate from the run's evidence instead of trusting a saved traffic light.
function evaluate(folder) {
    const read=name=>JSON.parse(readFileSync(join(folder,name+'.json'),'utf8'))
    const env=read('environment'),codes=read('checks')
    const summary=report(codes,read)
    if(codes.frames===0) {
        try {
            const {gpu,browser,size}=read('frames')
            Object.assign(env,{gpu,browser,size})
        } catch { /* Missing evidence is already marked red. */ }
    }
    return {env,...summary}
}
const exit=status=>status==='red'?1:status==='yellow'?2:0
if(process.argv.length>2) {
    const [option,...paths]=process.argv.slice(2)
    if(option!=='--compare'||!paths.length) throw Error('Aufruf mit --compare <Laufordner> …')
    const reports=paths.map(evaluate)
    const {revision,wasm,source}=reports[0].env
    if(!revision||!wasm||!source||reports.some(r=>r.env.revision!==revision||r.env.wasm!==wasm||r.env.source!==source))
        throw Error('Verschiedene oder fehlende Git-/WASM-Stände getrennt prüfen.')
    console.log(JSON.stringify(reports,null,2))
    process.exitCode=reports.some(r=>r.status==='red') ? 1 : reports.some(r=>r.status==='yellow') ? 2 : 0
} else collect()

function collect() {
    const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
    const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
    const wasm='crates/engine-wasm/pkg/engine_wasm_bg.wasm'
    mkdirSync('.engine/release110',{recursive:true})
    const dir=mkdtempSync('.engine/release110/run-')
    const file=name=>join(dir,name)
    const save=(name,data)=>writeFileSync(file(name),JSON.stringify(data,null,2)+'\n')
    const source=()=>{
        const hash=createHash('sha256')
        const paths=git('ls-files','--modified','--others','--exclude-standard','-z','--','crates','packages','tools','examples').split('\0').filter(Boolean)
        for(const path of paths.sort()) {
            hash.update(path)
            try {hash.update(digest(path))} catch {hash.update('missing')}
        }
        hash.update(git('diff','--cached','--raw','--','crates','packages','tools','examples'))
        return hash.digest('hex')
    }
    const env={revision:git('rev-parse','HEAD'),source:source(),dirty:git('status','--porcelain','--','crates','packages','tools','examples'),
        started:new Date().toISOString(),cpu:cpus()[0].model.trim(),os:[platform(),release(),process.arch],node:process.version}
    const results={}
    function run(id,cmd,args,cwd='.',json=false) {
        console.log(dir,id)
        const result=spawnSync(cmd,args,{cwd,encoding:'utf8',windowsHide:true,timeout:600000,maxBuffer:32*1024*1024})
        writeFileSync(file(id+'.log'),[result.stdout,result.stderr,result.error].filter(Boolean).join('\n'))
        results[id]=result.status??-1
        if(json && result.status===0) {
            try {save(id+'.json',JSON.parse(result.stdout))}
            catch {results[id]=-1}
        }
        save('checks.json',results)
    }
    const node=(id,args,json=false)=>run(id,process.execPath,args,'.',json)
    function npm(id,script) {
        const win=process.platform==='win32'
        run(id,win?'cmd.exe':'npm',win?['/d','/c','npm','run',script]:['run',script],'examples/web-demo')
    }
    run('format','cargo',['fmt','--all','--','--check'])
    run('clippy','cargo',['clippy','--workspace','--all-targets','--','-D','warnings'])
    run('wasmClippy','cargo',['clippy','-p','engine-wasm','--target','wasm32-unknown-unknown','--','-D','warnings'])
    npm('build','build')
    if(results.build===0) {
        env.wasm=digest(wasm)
        npm('tests','test')
        node('validation',['tools/engine-cli.ts','game_validate','--rust'],true)
        node('dependencies',['tools/engine-cli.ts','engine_dependencies'],true)
        npm('sdk','test:sdk')
        if(results.sdk===0) save('sdk.json',JSON.parse(readFileSync('.engine/sdk/verified.json','utf8')))
        node('quality',['--expose-gc','tools/quality.ts'],true)
        node('frames',['tools/release110-browser.mjs',dir],true)
        node('memory',['tools/memory103-browser.mjs','50',file('memory.json')])
        node('stress',['examples/web-demo/network-stress.mjs'])
        node('interactions',['examples/web-demo/network-stress.mjs','--physics'])
        node('sprint',['tools/network109-browser.mjs'])
        node('course',['tools/network109-browser.mjs','--character','--120'])
        results.version=env.wasm===digest(wasm) && env.source===source() && env.revision===git('rev-parse','HEAD')?0:1
    }
    save('environment.json',env)
    save('checks.json',results)
    const summary=evaluate(dir)
    save('report.json',summary)
    console.table(summary.rows)
    console.log(file('report.json'))
    process.exitCode=exit(summary.status)
}
