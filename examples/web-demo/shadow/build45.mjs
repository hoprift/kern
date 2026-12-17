// Compatibility entry for Kern's local lab. Racing owns browser and server sources.
import {build} from 'vite'
import {racingAssets} from '../../../../racing/build-assets.js'
import {cpSync,writeFileSync,mkdtempSync,mkdirSync,readFileSync,readdirSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../../../../racing')
const base=resolve(here,'../../../.engine')
mkdirSync(base,{recursive:true})
const out=mkdtempSync(join(base,'racing-')),dist=join(out,'dist')
const common={configFile:false,envFile:false,root,cacheDir:join(base,'vite47'),logLevel:'error'}
await build({...common,plugins:[racingAssets()],build:{outDir:dist,target:'esnext',reportCompressedSize:false}})
const binary=readdirSync(join(dist,'assets')).find(name=>name.endsWith('.wasm'))
const sdk=join(root,'node_modules/@kern/runtime')
if(!binary||!readFileSync(join(dist,'assets',binary)).equals(readFileSync(join(sdk,'engine_wasm_bg.wasm'))))
    throw Error('Racing-Client und SDK verwenden unterschiedliche WASM-Dateien')
await build({...common,publicDir:false,ssr:{noExternal:['three']},build:{
    ssr:true,target:'node24',outDir:join(out,'server'),
    rolldownOptions:{input:{online:join(root,'server/online.mjs'),worker:join(root,'server/worker.mjs')},
        external:['ws','@kern/runtime'],output:{entryFileNames:'[name].mjs'}}}})
for(const name of ['ws','@kern/runtime'])cpSync(join(root,'node_modules',name),join(out,'node_modules',name),{recursive:true})
cpSync(join(root,'server/dashboard.html'),join(out,'server/dashboard.html'))
writeFileSync(join(out,'package.json'),JSON.stringify({private:true,type:'module'}))
writeFileSync(join(out,'online45.mjs'),`import {main} from './server/online.mjs'
import {pathToFileURL} from 'node:url'
export * from './server/online.mjs'
export const closedVersion=46
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main()
`)
writeFileSync(join(base,'racing-current.txt'),out)
console.log(out)
