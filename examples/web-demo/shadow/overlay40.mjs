// Patch only the response of the dedicated loopback test server.
export function instrumentPilot(source){
    const hooks=[
        ["function startRace(){\n reset(mode!=='solo')","function startRace(){\n reset(mode!=='solo')\n pilot40?.reset(driver,{online,action:useAction,bots:bots.length,laps})"],
        ['else advanceBots(bots,driver,elapsed,dt,goal)',
         'else if(pilot40)pilot40.advanceBots(bots,driver,elapsed,dt,goal);else advanceBots(bots,driver,elapsed,dt,goal)'],
        ['driveCar(driver,controls,dt)','if(pilot40)pilot40.tick(driver,controls,dt);else driveCar(driver,controls,dt)'],
        [`const steps=Math.ceil(dt*120)
  for(let i=0;i<steps&&mode==='race';i++)drive(dt/steps)`,
        `if(pilot40&&!online)pilot40.frame(driver,dt,drive,()=>mode==='race')
  else {
   const steps=Math.ceil(dt*120)
   for(let i=0;i<steps&&mode==='race';i++)drive(dt/steps)
  }`],
        ['if(adaptive.available)drawFrame(now,render,mode)',
        "if(adaptive.available)drawFrame(now,pilot40&&!online&&mode==='race'?t=>pilot40.render(driver,()=>render(t)):render,mode)"],
        ["function showLaps(){","if(pilot40)laps=1\nfunction showLaps(){"],
        ["function setupOpponents(){",`if(pilot40){
 const level=new URLSearchParams(location.search).get('opponents')
 difficulty=['easy','medium','hard'].includes(level)?level:'none'
}
function setupOpponents(){`]
    ]
    let code=source.replaceAll('\r\n','\n')
    for(const [anchor,replacement] of hooks){
        if(code.split(anchor).length!==2)throw Error('Racing-Pilot passt nicht mehr zu main.js')
        code=code.replace(anchor,replacement)
    }
    return `let pilot40=null
if(new URLSearchParams(location.search).get('pilot')==='1'){
    try{
        const path='/__kern32/racing40.mjs'
        pilot40=await (await import(/* @vite-ignore */ path)).connect()
    }catch(e){console.warn('Racing bleibt aktiv',e)}
}
`+code
}
