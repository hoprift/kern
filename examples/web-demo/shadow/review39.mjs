// Rebuild the local evidence every time. No game can consume this as a switch.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const dir=new URL('../../../.engine/',import.meta.url)
const read=name=>JSON.parse(readFileSync(new URL(name,dir),'utf8'))
const report={complete:false,cutover:false,authority:'original',games:{}}
function save(){
    writeFileSync(new URL('review39.json',dir),JSON.stringify(report,null,2)+'\n')
}
save()
const sdk=read('sdk/migration.json')
assert.ok(sdk.ok&&sdk.integrity&&sdk.cutover===false&&sdk.integrity===read('sdk/verified.json').integrity)
report.integrity=sdk.integrity
function run(file,...args){
    const text=execFileSync(process.execPath,[fileURLToPath(new URL(file,import.meta.url)),...args],
        {windowsHide:true,encoding:'utf8',maxBuffer:8*1024*1024,stdio:['ignore','pipe','inherit']})
    console.log(text)
    return text.split(/\r?\n/)
}
for(const game of ['racing','shooter']){
    const verify=(file,...args)=>{
        const lines=run(file,game,...args).filter(l=>l.startsWith('verified '))
        assert.equal(lines.length,1)
        const result=JSON.parse(lines[0].slice(9))
        assert.equal(result.game,game)
        return result
    }
    const session=verify('browser.mjs')
    const party=verify('party36.mjs','--stress')
    assert.ok(session.stop&&session.restart&&session.overload&&session.fallback&&party.stress)
    assert.equal(party.results.length,game==='racing'?3:2)
    const cut=run('party36.mjs',game,'--stress','--cut')
    assert.ok(cut.includes(game+' live disconnect '+(game==='racing'?'racing':'lobby')))
    const live=session.active
    const blockers=['human-playtest','hardware-frame-budget']
    if(live.maxDeltaM>.01)blockers.push('variable-frame-drift')
    if(live.groundDifferences)blockers.push('ground-contact')
    report.games[game]={session,party,disconnect:true,blockers}
    save()
}
run('../../../tools/parity38.mjs')
run('../../../tools/fire37.mjs')
report.complete=true
save()
console.log('Vergleich abgeschlossen. Steuerung bleibt bei den Spielen.')
