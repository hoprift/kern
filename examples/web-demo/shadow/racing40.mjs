import {createPilot} from './pilot40.mjs'

export async function connect(){
    function fail(error){
        console.error(error)
        const message=document.createElement('div')
        message.setAttribute('role','alert')
        message.style.cssText='position:fixed;inset:0;display:grid;place-content:center;background:#081226ed;color:white;z-index:2147483647;font:600 18px system-ui;text-align:center'
        message.textContent='Kern konnte das Rennen nicht ausführen. '+error.message
        const retry=document.createElement('button')
        retry.textContent='Neu laden'
        retry.style.cssText='position:static;transform:none;width:auto;margin:20px;padding:12px'
        retry.onclick=()=>location.reload()
        message.append(retry)
        document.body.append(message)
    }
    let timer
    try{
        const sdk=await Promise.race([
            import('./sdk/index.js').then(m=>m.init()),
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Zeitüberschreitung')),10000)})
        ])
        if(sdk.version!=='0.11.0'||['raceStage','raceMotion','raceGrid','raceContacts','raceItems'].some(k=>typeof sdk[k]!=='function'))
            throw Error('SDK inkompatibel')
        globalThis.kernRace=sdk
        const pilot=createPilot(fail)
        globalThis.kernPilot=Object.freeze({status:pilot.status})
        return pilot
    }catch(error){fail(error);throw error}
    finally{clearTimeout(timer)}
}
