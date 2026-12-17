import {createPilot} from './pilot40.mjs'
import * as road from '/route.js'
import * as driver from '/driving.js'
import * as surfaces from '/chassis.js'
import * as specials from '/specials.js'
import * as obstacles from '/obstacles.js'
import {padAt} from '/pads.js'

export async function connect(){
    const queries={padAt,brakeSpeed:driver.brakeSpeed,get obstacles(){return obstacles.obstacles},
        laneAt:obstacles.laneAt,eruption:obstacles.eruption}
    const button=document.createElement('button')
    button.id='pilot40'
    button.style.cssText='position:fixed;left:12px;bottom:12px;z-index:10000;background:#102131;color:white;border:1px solid #87d6bb;padding:9px 14px;border-radius:8px;font:600 13px system-ui'
    Object.assign(button.style,{width:'auto',height:'auto',maxWidth:'90vw',transform:'none',pointerEvents:'auto'})
    document.body.append(button)
    const reasons={idle:'Klassisch · 1 Runde · mit oder ohne KI',excluded:'Modus ausgeschlossen',traffic:'KI-Abweichung',
        initial:'Startprüfung',manual:'manuell',simulation:'Simulation',invalid:'ungültiger Wert',
        context:'Strecke oder Takt',drift:'Abweichung',lap:'Rundenzeit'}
    function notify(reason,report){
        const label={distance:'Strecke',x:'Spur',v:'Tempo',lateral:'Seitentempo',yaw:'Winkel',
            yawRate:'Drehrate',steer:'Lenkung',slip:'Schlupf',lift:'Höhe',gear:'Gang',air:'Flug',tow:'Windschatten'}
        const key=report?.difference&&Object.keys(report.difference).sort((a,b)=>
            Math.abs(report.difference[b])-Math.abs(report.difference[a]))[0]
        const detail=key?' · '+label[key]+' bei '+Math.round(report.at.distance)+' m':''
        button.textContent=reason==='kern'?'Kern aktiv · Zu Racing wechseln':
            reason==='manual'?'Racing aktiv · Zu Kern wechseln':'Racing · '+reasons[reason]+detail
        button.disabled=reason!=='kern'&&reason!=='manual'
        button.style.opacity='1'
        button.style.background=reason==='kern'?'#075746':reason==='manual'?'#18436a':key?'#863700':'#102131'
        if(key)console.warn('Kern',report)
    }
    notify('idle')
    let kern,timer
    try{
        kern=await Promise.race([
            import('./sdk/index.js').then(m=>m.init()),
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout')),8000)})
        ])
        if(kern.version!=='0.11.0')throw Error('SDK')
    }catch{notify('initial');return null}
    finally{clearTimeout(timer)}
    const pilot=createPilot({driver,road,surfaces,specials,queries,kern,notify})
    button.onclick=()=>{
        if(pilot.status().reason==='manual')pilot.resume()
        else pilot.stop()
        button.blur()
    }
    globalThis.kernPilot=Object.freeze({status:pilot.status,stop:pilot.stop})
    return pilot
}
