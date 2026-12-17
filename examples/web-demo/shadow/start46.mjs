import {runtime} from './start45.mjs'
import {randomBytes} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const dir=fileURLToPath(new URL('../../../.engine/closed46/',import.meta.url))
mkdirSync(dir,{recursive:true})
const key=join(dir,'zugang.txt')
if(!existsSync(key))writeFileSync(key,randomBytes(18).toString('base64url'),{flag:'wx',mode:0o600})
if(runtime.closedVersion!==46)throw Error('Bitte zuerst npm run build:racing ausführen')
const server=await runtime.listen({port:5346,host:'127.0.0.1',closed:readFileSync(key,'utf8').trim(),file:join(dir,'results.sqlite')})
console.log('Testzugang in '+key)
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(16*60000))
