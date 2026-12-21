// Exercise only the installed archive. No imports from the workspace runtime.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const browser = [
    process.env.KERN_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p))
if (!browser) throw Error('Set KERN_BROWSER to a Chromium executable')
const output = resolve('../../.engine/sdk')
const latest = JSON.parse(readFileSync(join(output, 'latest.json'), 'utf8'))
assert.match(latest.filename, /^kern-runtime-[0-9.]+\.tgz$/)
const archive = join(output, latest.filename)
assert.equal(
    'sha512-' + createHash('sha512').update(readFileSync(archive)).digest('base64'),
    latest.integrity
)
const dir = mkdtempSync(join(tmpdir(), 'kern-check-'))
const root = join(dir, 'node_modules/@kern/runtime')
const write = (name, body) => writeFileSync(join(dir, name), body)
const run = (args) => execFileSync(process.execPath, args, { cwd: dir, encoding: 'utf8', windowsHide: true,timeout:120000 })
const probe = `
import type {Kern,SceneOptions,Snapshot} from '@kern/runtime'
import {simulateRegion,generateScenario,ruleGraph,hullForces,transitionRagdoll,createSociety} from '@kern/runtime'
import {blueprintFromPrompt,PROGRESSION_ACTION,capabilities,inspectBlueprint,campBlueprint,rigFromPreset, type CameraRig, type CameraSubject, type CameraPose} from '@kern/runtime'

function exerciseCamera(kern: Kern) {
    const trial=simulateRegion({plan:{id:'probe',revision:1,hz:60,climate:{seed:3,dayTicks:3600,seasonDays:3},
        objects:[{id:'actor',position:[0,0,0],components:{life:{}}}]},until:60})
    if(trial.save.objects.actor.life!.thirst>=100||ruleGraph(generateScenario('Sammle drei Kristalle',true)).length!==4||
        hullForces(500,1,1,.5,0).acceleration!==0||transitionRagdoll({},{},0,true,1).weight!==1||
        createSociety({a:'red',b:'red'}).attitude('a','b')!=='ally')throw Error('Systems probe')
    const match=kern.match({mode:'coop',teamA:1,teamB:2,limit:10,target:1})
    if(match.step({interact:3}).outcome!=='a'||!blueprintFromPrompt('Erreiche zwei Tore mit Minikarte').experience?.map)
        throw Error('Missing host rules or prompt profiles')
    const plan=inspectBlueprint(campBlueprint('Sammle, rette und verteidige das Lager nachts auf einer Insel'))
    if(PROGRESSION_ACTION.craft!==1<<22 || !inspectBlueprint({...plan.blueprint,progression:true}).blueprint.progression)
        throw Error('Missing progression API')
    if(!capabilities.schema || plan.worldPrompt!=='Marea' || typeof kern.prepareBlueprint!=='function')
        throw Error('Missing blueprint API')
    const camera: CameraRig = rigFromPreset('vehicle.chase')
    const dt = 1/60
    function run(steps: number) {
        const game = kern.open({scene:'character',tickRate:60})
        try {
            game.start()
            function sample(frame: Snapshot, seconds: number) {
                const i = frame.ids.indexOf(game.actor)
                if (i < 0) throw Error('Missing camera subject')
                const o = i * frame.stride
                const [x,y,z,qx,qy,qz,qw] = frame.data.subarray(o,o+7)
                const subject: CameraSubject = {
                    position:[x,y,z], yaw:Math.atan2(2*(qx*qz+qw*qy),1-2*(qx*qx+qy*qy))
                }
                const pose: CameraPose = camera.update(seconds,subject)
                if (![...pose.position,...pose.look,pose.fov,pose.roll].every(Number.isFinite))
                    throw Error('Invalid camera pose')
                return {subject,pose}
            }
            const start = structuredClone(sample(game.frame(0),0))
            let end = start
            for (let i=0;i<steps;i++) end = sample(game.frame(dt,{x:0,y:1,actions:0}),dt)
            return {start,end}
        } finally { game.dispose() }
    }
    const {start,end} = run(60)
    if (!(end.subject.position[2] < start.subject.position[2] &&
          end.pose.position[2] < start.pose.position[2] && end.pose.look[2] < start.pose.look[2]))
        throw Error('Camera did not follow character')
    camera.resetChase()
    if (JSON.stringify(run(0).start) !== JSON.stringify(start)) throw Error('Camera reset mismatch')
    return {start,end}
}
export function exercise(kern: Kern){
    const generated=kern.prepareGame('Sammle drei Kristalle und öffne die Tür')
    if(!generated.ok||kern.playtest(generated.definition).outcome!=='won')throw Error('Generated game failed')
    const escort=kern.gameplay({version:1,title:'Team',objective:'Folge',seconds:10,world:'arena',resource:'Team',
        player:{controller:'character',camera:'third-person',health:100},
        objects:[{id:'home',kind:'switch',center:[0,1,0],half:[1,2,1],trigger:{on:'use'}},
          {id:'exit',kind:'finish',center:[0,1,-9],half:[1,2,1],trigger:{on:'use',end:'win'}}],
        squad:{exit:'exit',people:[{id:'friend',at:'home',join:'home',faction:'neutral',health:100,speed:4}]}})
    try{
        escort.start()
        const frame=escort.step({x:0,y:0,actions:1<<14})
        if(frame.state.npcs?.people[0].faction!=='ally'||!frame.events.some(e=>e.type==='npc'))
            throw Error('NPC join missing')
        const copy=kern.restoreGameplay(JSON.parse(JSON.stringify(escort.save())))
        try{
            const input={x:0,y:1,actions:0}
            for(let i=0;i<60;i++){copy.step(input);escort.step(input)}
            if(copy.save().hash!==escort.save().hash||copy.state().npcs!.people[0].z>=0)
                throw Error('Escort continuation mismatch')
        }finally{copy.dispose()}
    }finally{escort.dispose()}
    const live=kern.gameplay(generated.definition)
    try{
        live.start()
        const input={x:0,y:1,actions:0}
        for(let i=0;i<15;i++)live.step(input)
        const restored=kern.restoreGameplay(JSON.parse(JSON.stringify(live.save())))
        try{
            const expected=live.step(input),actual=restored.step(input)
            if(expected.state.tick!==16||actual.state.tick!==16||
                !actual.transforms.count||JSON.stringify(actual.events)!==JSON.stringify(expected.events)||
                live.save().hash!==restored.save().hash)throw Error('Gameplay restore mismatch')
        }finally{restored.dispose()}
    }finally{live.dispose()}
    const results=[]
    const trial=kern.game({version:1,title:'Tor',objective:'Tor erreichen',seconds:10,world:'arena',resource:'Gold',
        player:{controller:'character',camera:'third-person',health:5},
        combat:{clear:true,weapon:{range:4,damage:10,cooldownMs:500},enemies:[
            {id:'guard',spawn:[0,-3],speed:1,sight:5,health:10,range:1,damage:5,windupMs:500,cooldownMs:500,reward:5}]},
        objects:[{id:'ziel',kind:'finish',center:[0,1,-2],half:[1,2,.5],trigger:{on:'enter',points:10,end:'win'}}]})
    try {
        trial.record()
        trial.start()
        for(let i=0;i<120&&!trial.finished;i++)trial.frame(1/60,{x:0,y:1,actions:1<<15})
        if(trial.combatStatus()?.enemies[0].mode!=='down'||trial.gameStatus()?.phase!=='won'||trial.gameStatus()?.score!==15||kern.verify(trial.save()).hash!==trial.hash)
            throw Error('Game definition or replay')
    } finally {trial.dispose()}
    const road=new Float64Array(36)
    road[12]=1
    road.set([7.5,16,240/3.6,23,12,1,0,0,0,1,0,0,0,0,1,0,0,-10,10,1],16)
    if(!kern.roadTick(road) || !(road[0]>0 && road[2]>0)) throw Error('Road integration')
    const extended=new Float64Array(48)
    extended.set(road)
    extended.set([35,74,1,0,0,0,200,21],36)
    if(!kern.roadTick(extended)||extended[36]>=35)throw Error('Nitro')
    const track=new Float64Array(80)
    track.set(extended);track[48]=62;track[61]=100
    if(!kern.roadTick(track)||!kern.roadEvents(track))throw Error('Track')
    if(!kern.partyImpact(track,new Float64Array([.5,0,0,0,1,-5,5,500,0]))||track[3]<1)throw Error('Party impact')
    const pair=new Float64Array(19)
    if(!kern.roadPairs(pair,500,.05)||!pair[17])throw Error('Contacts')
    if(!kern.traffic(track,new Float64Array(16),500))throw Error('Traffic')
    const duel=new Float64Array(41)
    for(const i of [18,27])duel.set([2,.3,1,.1,35,60,10,30,.5],i)
    duel[0]=duel[9]=100;duel[4]=2;duel[6]=1;duel[36]=5
    if(!kern.duelTick(duel)||duel[9]!==65)throw Error('Duel')
    const query=new Float64Array(14)
    query[5]=-1
    if(!kern.shotBatch(new Float64Array(0),query)||query[12]!==-125)throw Error('Shot')
    const sim=kern.physics(120)
    try {
        const w=sim.raw, id=w.spawn(0,1,0,1)
        const lift=w.add_static_box(8,0,8,1,.2,1,0)
        if(!w.move_platform(lift,0,.1,0)||!w.remove_static(lift))throw Error('Platform')
        w.set_motion_options(true,true)
        if(w.sleeping_count()!==0) throw Error('Unexpected idle body')
        if(!w.set_static_material(w.add_static_box(0,-0.5,0,10,0.5,10,0),0.4,0.2) ||
           !w.set_collider_obb(id,[1,0.5,0.5,0,0.6,0,0.8]) ||
           !w.set_body(id,0,2,0.5,0,1,0) ||
           w.apply_loads(new Float32Array([id,2,0,0,0,2,0]),false)!==1) throw Error('Physics setup')
        w.step()
        if(!(w.entity_info(id)[0]>0)) throw Error('Impulse')
    } finally {sim.dispose()}
    const match=kern.open({scene:'character',tickRate:60,players:['human','human'],rules:{
        countdownTicks:120,limitTicks:1800,
        spawns:[{feet:[0,0,4]},{feet:[-2,0,4]}],
        goals:[{center:[0,1,-1],half:[2,2,1],points:100}],forbidden:[]
    }})
    try {
        match.enableRewind()
        match.start()
        match.frame(1/60)
        const gap=match.rewindGap(0,0,1)
        if(gap===null || Math.abs(gap-1.3)>.001 || match.rewindRay(0,0,[-1,0,0],4)?.seat!==1)
            throw Error('Historic collision mismatch')
    } finally {match.dispose()}
    for(const scene of ['character','racing'] as const)for(const tickRate of [60,120]){
        const settings:SceneOptions={scene,tickRate,character:scene==='character'?kern.directionalProfile:undefined}
        const game=kern.open(settings)
        const observer=kern.shadow({scene:settings,toleranceM:0})
        try{
            game.start()
            const cmd={x:0,y:1,actions:0}
            game.frame(1/tickRate,cmd)
            if(!observer.observe(1,cmd,game.actorPosition()) || observer.observe(2,cmd,[200,0,0]) ||
                observer.report().reason!=='distance') throw Error('Shadow comparison failed')
        }finally{observer.stop();game.dispose()}
        const playback=kern.open(settings)
        try{
            const game=playback
            game.record()
            game.start()
            let calls=0
            const clock=kern.bindSimulation({game,hz:tickRate,legacy:(_,t)=>{
                if(calls++!==t)throw Error('Legacy tick mismatch')
            },mapInput:scene==='character'?v=>kern.directionalInput(v):undefined})
            clock.enqueue(0,{x:0,y:1,actions:0})
            clock.enqueue(tickRate+1,{x:.25,y:1,actions:0})
            for(let i=1;i<=432;i++)clock.advance(Math.round(i*1e6/144))
            const frame:Snapshot=game.frame(0)
            if(calls!==tickRate*3||!frame.count||!frame.data.every(Number.isFinite))throw Error('Invalid transforms')
            game.pause()
            const bytes=game.save()
            const result=kern.verify(bytes)
            if(result.tick!==tickRate*3||result.hash!==game.hash)throw Error('Replay mismatch')
            results.push({scene,tickRate,...result})
        }finally{playback.dispose()}
    }
    exerciseCamera(kern)
    return results
}`

async function checkBrowser(files) {
    const token = randomUUID()
    const html = `<!doctype html><script type="importmap">{"imports":{"@kern/runtime":"/index.js"}}</script>
    <script type="module">
    let result
    try{
        const {init}=await import('/index.js')
        const {exercise}=await import('/probe.js')
        const {exerciseMaps}=await import('/forma-probe.mjs')
        const kern=await init()
        result={basic:exercise(kern),maps:await exerciseMaps(kern,await (await fetch('/maps.json')).json(),(url)=>fetch(url))}
    }catch(error){result={error:String(error)}}
    await fetch('/result',{method:'POST',headers:{'x-probe':'${token}'},body:JSON.stringify(result)})
    </script>`
    const received = Promise.withResolvers()
    const server = createServer((req, res) => {
        if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(html)
        if (req.url === '/result' && req.headers['x-probe'] === token) {
            let text = ''
            req.on('data', (chunk) => {
                if (text.length < 65536) text += chunk
            })
            req.on('end', () => {
                res.end()
                received.resolve(text)
            })
            return
        }
        const file = files.get(req.url)
        if (!file) return res.writeHead(404).end()
        res.writeHead(200, {
            'Content-Type': req.url.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        }).end(file)
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const child = spawn(
        browser,
        [
            '--headless=new',
            '--disable-extensions',
            '--disable-component-update',
            '--enable-automation',
            '--no-first-run',
            '--disable-background-networking',
            '--no-default-browser-check',
            '--user-data-dir=' + join(dir, 'profile'),
            'http://127.0.0.1:' + server.address().port + '/',
        ],
        { windowsHide: true, stdio: 'ignore' }
    )
    const exited = once(child, 'exit')
    const timer = setTimeout(() => received.reject(Error('SDK browser timeout')), 90000)
    try {
        const body = await Promise.race([
            received.promise,
            exited.then(([code]) => {
                // Edge may hand the URL to a separate process and exit successfully.
                if(code===0)return received.promise
                throw Error('Browser exited early: '+code)
            }),
        ])
        return JSON.parse(body)
    } finally {
        clearTimeout(timer)
        server.close()
        server.closeAllConnections()
        if (child.exitCode === null && child.pid) {
            child.kill()
            await exited
        }
    }
}
try {
    write('package.json', JSON.stringify({ name: 'kern-consumer', private: true, type: 'module' }))
    run([
        process.env.npm_execpath,
        'install',
        '--offline',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--no-save',
        archive,
    ])
    const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'))
    assert.equal(manifest.version, latest.version)
    const files = new Map()
    for (const [name, expected] of Object.entries(manifest.files)) {
        assert.match(name, /^(?:[\w-]+\/)*[\w.-]+$/)
        const bytes = readFileSync(join(root, name))
        assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, name)
        if (name.endsWith('.js') || name.endsWith('.wasm')) files.set('/' + name, bytes)
    }
    write('probe.ts', probe)
    write(
        'tsconfig.json',
        JSON.stringify({
            compilerOptions: {
                strict: true,
                types: [],
                target: 'ES2022',
                module: 'NodeNext',
                noEmitOnError: true,
            },
            files: ['probe.ts'],
        })
    )
    try {
        run([resolve('node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'])
    } catch (err) {
        console.error(err.stdout)
        throw err
    }
    files.set('/probe.js', readFileSync(join(dir, 'probe.js')))
    const maps = JSON.parse(readFileSync('forma.config.json', 'utf8')).maps.filter((m) => m.manifestHash)
    assert.equal(maps.length, 3)
    const source = readFileSync('forma-probe.mjs')
    write('forma-probe.mjs', source)
    files.set('/forma-probe.mjs', source)
    files.set('/maps.json', JSON.stringify(maps))
    for (const map of maps) {
        const manifest = JSON.parse(readFileSync(join(map.pack, 'manifest.json'), 'utf8'))
        for (const file of manifest.files) {
            const path = map.pack + '/' + file
            assert.ok(!file.includes('..') && !file.includes('\\\\') && !file.startsWith('/'))
            files.set('/' + path, readFileSync(path))
        }
    }
    write(
        'test.mjs',
        `import {init} from '@kern/runtime'
    import {readFileSync} from 'node:fs'
    import {exercise} from './probe.js'
    const kern=await init(readFileSync(new URL(import.meta.resolve('@kern/runtime/wasm'))))
    import {exerciseMaps} from './forma-probe.mjs'
    import {join} from 'node:path'
    const maps=await exerciseMaps(kern,${JSON.stringify(maps)},async url=>new Response(readFileSync(join(${JSON.stringify(process.cwd())},url))))
    console.log(JSON.stringify({basic:exercise(kern),maps}))`
    )
    const node = JSON.parse(run(['test.mjs']))
    const web = await checkBrowser(files)
    if (web.error) throw Error(web.error)
    const deterministic = (data) =>
        JSON.parse(
            JSON.stringify(data, (key, value) => (key === 'ms' || key === 'loadMs' ? undefined : value))
        )
    assert.deepEqual(deterministic(web), deterministic(node))
    const report = JSON.stringify({ ...latest, ok: true, abi: manifest.abi, node, web }, null, 2)
    writeFileSync(join(output, 'verified.json'), report + '\n')
    console.log(report)
} finally {
    // Edge can retain locks on nested profile files after the parent exits.
    // Retry the whole directory, avoiding recursive retries at every level.
    for(let i=0;i<5;i++){
        try{await rm(dir,{recursive:true,force:true});break}
        catch(error){
            if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error.code))throw error
            if(i===4)console.warn('Temporary browser profile still in use:',dir)
            else await new Promise(resolve=>setTimeout(resolve,500))
        }
    }
}
