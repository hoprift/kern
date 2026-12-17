import {build} from 'vite'
import {cpSync,mkdirSync,readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {relative,join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {sdkFiles} from './server.mjs'
import {instrumentPilot,instrumentDriving,instrumentAction} from './overlay40.mjs'
import {offlineModule} from './offline43.mjs'
import {partyModule,raceModule} from './overlay44.mjs'

const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../../../../racing')
const base=resolve(here,'../../../.engine')
const files=sdkFiles()
if(!files.get('sdk/engine_wasm_bg.wasm').equals(readFileSync(resolve(here,'../../../crates/engine-wasm/pkg/engine_wasm_bg.wasm'))))
    throw Error('SDK veraltet')
const out=mkdtempSync(join(base,'racing-')),web=join(out,'web')
const common={configFile:false,envFile:false,root,cacheDir:join(base,'vite45'),logLevel:'error',
    plugins:[{name:'kern-racing',enforce:'pre',transform(code,id){
        const file=relative(root,id.split('?')[0])
        if(file==='driving.js')return instrumentDriving(code)
        if(file==='action.js')return instrumentAction(code)
        if(file==='main.js')return raceModule(instrumentPilot(code))
        if(file==='party.js')return partyModule(code,true)
        if(['finish-order.js','stunts.js','ghost.js','records.js'].includes(file))return offlineModule(file,code)
        if(relative(here,id)==='race44.mjs'){
            // Use the pre-transformed modules and the exact binary served to browsers.
            return `import {readFileSync} from 'node:fs'
import * as wasm from './web/__kern32/sdk/engine_wasm.js'
wasm.initSync({module:readFileSync(new URL('./web/__kern32/sdk/engine_wasm_bg.wasm',import.meta.url))})
`+code.slice(code.indexOf('globalThis.kernRace='),code.indexOf('const hook='))+
              code.slice(code.indexOf('const driving=')).replace('hook.deregister()','')
        }
    }}]}
await build({...common,build:{outDir:web,target:'esnext',reportCompressedSize:false}})
for(const name of ['pilot40.mjs','racing40.mjs'])files.set(name,readFileSync(join(here,name)))
for(const [name,bytes] of files){
    const dest=join(web,'__kern32',name)
    mkdirSync(dirname(dest),{recursive:true})
    writeFileSync(dest,bytes)
}
await build({...common,publicDir:false,ssr:{noExternal:["three"]},build:{ssr:true,target:'node24',outDir:out,emptyOutDir:false,
    rollupOptions:{input:{worker44:join(here,'worker44.mjs'),party44:join(here,'party44.mjs')},
        external:['ws','./web/__kern32/sdk/engine_wasm.js'],output:{entryFileNames:'[name].mjs'}}}})
cpSync(join(here,'../node_modules/ws'),join(out,'node_modules/ws'),{recursive:true})
for(const name of ['online45.mjs','closed46.mjs','test46.html'])cpSync(join(here,name),join(out,name))
writeFileSync(join(out,'package.json'),JSON.stringify({private:true,type:'module'}))
writeFileSync(join(base,'racing-current.txt'),out)
console.log(out)
