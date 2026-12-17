// Serve a local overlay. No configuration, cache or source files in the game are changed.
import {partyModule,raceModule} from './overlay44.mjs'
import {offlineModule} from './offline43.mjs'
import {instrumentPilot,instrumentDriving,instrumentAction} from './overlay40.mjs'
import { createServer } from 'vite'
import { readFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here=fileURLToPath(new URL('.',import.meta.url))
const project=resolve(here,'../../..')
const prefix='/__kern32/'
const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file),'utf8'))

export function sdkFiles() {
    const dir=join(project,'.engine/sdk')
    const {filename,integrity,version}=read(dir,'verified.json')
    if(version!=='0.11.0'||filename!=='kern-runtime-0.11.0.tgz'||!read(dir,'verified.json').ok)
        throw Error('SDK 0.11.0 zuerst mit npm run test:sdk prüfen')
    const file=join(dir,filename)
    if('sha512-'+createHash('sha512').update(readFileSync(file)).digest('base64')!==integrity)
        throw Error('SDK-Prüfsumme stimmt nicht')
    const tmp=mkdtempSync(join(dir,'shadow-'))
    try {
        execFileSync('tar',['-xf',file,'-C',tmp],{windowsHide:true})
        const root=join(tmp,'package')
        const files=new Map()
        for(const name of Object.keys(read(root,'manifest.json').files)){
            if(!/^[a-zA-Z0-9_/-]+\.(js|wasm)$/.test(name)) continue
            files.set('sdk/'+name,readFileSync(join(root,name)))
        }
        if(!files.has('sdk/index.js') || !files.has('sdk/engine_wasm_bg.wasm')) throw Error('SDK unvollständig')
        return files
    } finally {rmSync(tmp,{recursive:true,force:true})}
}

const hooks={
    racing: ['driveCar(driver,controls,dt)',`const kernBefore=globalThis.kernProbe?.before(driver,controls,dt,course.id,roadPoint)
 globalThis.kernProbe?.traffic(kernBefore,online?[]:bots)
 driveCar(driver,controls,dt)`],
    shooter:['if(live&&(active||equipment.open))player.update(dt,keys,yaw,event=>{',
        `if(live&&(active||equipment.open)){
    const kernBefore=globalThis.kernProbe?.before(player,keys,dt,world===solo?'solo':world.map,world===solo?boxes:arena.boxes,yaw,aim)
    player.update(dt,keys,yaw,event=>{`]
}

export function instrument(game,source){
    const [anchor,replacement]=hooks[game]
    if(source.split(anchor).length!==2) throw Error('Messpunkt nicht eindeutig: '+game)
    if(game==='racing'){
        const tail='else advanceBots(bots,driver,elapsed,dt,goal)'
        const impact='partyImpact(driver,message)'
        if([tail,impact].some(s=>source.split(s).length!==2))throw Error('Kontaktmesspunkt fehlt')
        source=source.replace(tail,tail+'\n globalThis.kernProbe?.after(kernBefore,driver,roadPoint)')
            .replace(impact,'globalThis.kernProbe?.impact(message,driver.boost);'+impact)
    }
    if(game==='shooter'){
        const tail='},aim)'
        if(source.split(tail).length!==2 || source.indexOf(tail)<source.indexOf(anchor))throw Error('Ende des Bewegungsschritts fehlt')
        source=source.replace(tail,tail+'\n    globalThis.kernProbe?.after(kernBefore,player)\n  }')
    }
    return source.replace(anchor,replacement)
}

export async function serve(game,port=0,pilot=false){
    if(pilot&&game!=='racing')throw Error('Nur Racing')
    if(!Object.hasOwn(hooks,game)) throw Error('Unbekanntes Spiel')
    const root=resolve(project,'..',game)
    const cacheDir=join(project,'.engine','vite-shadow-'+game)
    mkdirSync(cacheDir,{recursive:true})
    let files
    try{
        files=sdkFiles()
        if(pilot){
            const dir=join(project,'.engine/sdk')
            if(!files.get('sdk/engine_wasm_bg.wasm').equals(readFileSync(join(project,'crates/engine-wasm/pkg/engine_wasm_bg.wasm'))))
                throw Error('Server und Browser verwenden unterschiedliche WASM-Builds')
            const migration=read(dir,'migration.json')
            if(!migration.ok||migration.integrity!==read(dir,'verified.json').integrity)throw Error('SDK-Prüfung fehlt')
            for(const name of ['pilot40.mjs','racing40.mjs'])files.set(name,readFileSync(join(here,name)))
        }
    }catch(error){throw new Error('Kern SDK konnte nicht geladen werden',{cause:error})}
    files.set('party.html',Buffer.from('<!doctype html><link rel="icon" href="data:,"><script src="/__kern32/client.js" data-game="'+game+'"></script>'))
    for(const name of ['client.js','worker.js','road.mjs','duel-worker.js']) files.set(name,readFileSync(join(here,name)))
    const server=await createServer({
        configFile:false,envFile:false,root,cacheDir,logLevel:'error',
        server:{host:'127.0.0.1',port,strictPort:true,hmr:false,watch:null,
            fs:{strict:true,allow:[root,cacheDir]},cors:false},
        plugins:[{
            name:'kern-local-observer',enforce:'pre',
            resolveId(id){
                if(game==='shooter'&&id==='/arena39.js')return join(root,'arena39.js').replaceAll('\\','/')
            },
            load(id){
                if(game==='shooter'&&relative(root,id)==='arena39.js')return readFileSync(join(here,'arena39.js'),'utf8')
            },
            configureServer(vite){
                vite.middlewares.use((req,res,next)=>{
                    if(!req.url.startsWith(prefix))return next()
                    const name=req.url.slice(prefix.length).split('?')[0]
                    const file=files.get(name)
                    if(!file){res.statusCode=404;res.end();return}
                    res.setHeader('Cache-Control','no-store')
                    res.setHeader('Content-Type',name==='party.html'?'text/html':name.endsWith('.wasm')?'application/wasm':'text/javascript')
                    res.end(file)
                })
            },
            transformIndexHtml(){
                if(pilot)return []
                return [{tag:'script',attrs:{src:prefix+'client.js','data-game':game,defer:true},injectTo:'head-prepend'}]
            },
            transform(code,id){
                if(pilot){
                    const file=relative(root,id.split('?')[0])
                    if(file==='driving.js')return instrumentDriving(code)
                    if(file==='action.js')return instrumentAction(code)
                    if(file==='main.js')return raceModule(instrumentPilot(code))
                    if(file==='party.js')return partyModule(code)
                    if(['finish-order.js','stunts.js','ghost.js','records.js'].includes(file))return offlineModule(file,code)
                    return
                }
                if(game==='racing'&&relative(root,id.split('?')[0])==='driving.js'){
                    const mark='b.previousGap=gap'
                    if(code.split(mark).length!==2)throw Error('KI-Messpunkt fehlt')
                    return code.replace(mark,'globalThis.kernProbe?.bot(b);'+mark)
                }
                if(relative(root,id.split('?')[0])!=='main.js')return
                try{return instrument(game,code)}
                catch(error){console.warn(error.message);return code}
            }
        }]
    })
    if(pilot){
        const {installParty}=await import('./party44.mjs')
        const dispose=installParty(server.httpServer)
        const close=server.close.bind(server)
        server.close=()=>{dispose();return close()}
    }
    await server.listen()
    return server
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const game=process.argv[2]
    const pilot=process.argv.includes('--pilot')
    const server=await serve(game,pilot?5340:game==='racing'?5332:5333,pilot)
    console.log('Kern · '+game+' · '+server.resolvedUrls.local[0]+(pilot?'?pilot=1&track=coast2&opponents=medium':'?kern=1'))
}
