import {readFileSync} from 'node:fs'
const code=name=>readFileSync(new URL('./offline-'+name+'.mjs',import.meta.url),'utf8')
const field=code('field'),ghost=code('ghost')
export const action=code('action')
function replace(source,pattern,value){
    const result=source.replace(pattern,()=>value)
    if(result===source)throw Error('Racing-Adapter prüfen · '+pattern)
    return result
}
export function offlineModule(file,source){
    const src=source.replaceAll('\r\n','\n')
    switch(file){
        case 'stunts.js':return src+'\n'+field
        case 'ghost.js':{
            const storage=replace(src,/export function lapRecorder[^]*?(?=const key=)/,'')
            return replace(storage,/export function ghostPose[^]*$/,ghost)
        }
        case 'records.js':return "import {betterLap} from './ghost.js'\n"+
            replace(src,'if(previous&&previous<=time)','if(!betterLap(time,previous))')
        case 'finish-order.js':{
            // Replay clears the item session. A copied power would otherwise never expire.
            const order=replace(src,'bots.map(bot=>({...bot}))','bots.map(bot=>({...bot,power:null}))')
            return replace(replace(order,'const step=1/60','const step=1/120'),'60*300','120*300')
        }
        default:return undefined
    }
}
