import assert from 'node:assert/strict'

// Both passes call the actual Racing module. The observer never receives a mutable driver in its worker.
export async function checkDriving(browser,origin){
    const page=await browser.newPage()
    try{
        await page.route(origin+'driving-probe',r=>r.fulfill({contentType:'text/html',
            body:'<!doctype html><script src="/__kern32/client.js" data-game="racing"></script>'}))
        await page.goto(origin+'driving-probe')
        assert.equal(await page.evaluate(()=>kernProbe.report().status),'off')
        await page.evaluate(()=>kernProbe.start())
        await page.waitForFunction(()=>kernProbe.report().status==='ready')
        for(const mode of ['standard','bend','nitro']){
            const bend=mode==='bend'
            const result=await page.evaluate(async mode=>{
                const bend=mode==='bend'
                const {driveCar,newDriver}=await import('/driving.js')
                const {course,roadPoint,drivingTurn,length}=await import('/route.js')
                let start=0
                if(bend){
                    while(start<length && Math.abs(drivingTurn(start,0))<0.005)start++
                    if(start>=length)throw Error('Missing bend')
                }
                const run=async observed=>{
                    const driver=newDriver('coupe',true)
                    const frames=[]
                    if(bend)Object.assign(driver,{distance:start,furthest:start,v:15})
                    for(let t=0;t<(bend?128:480);t++){
                        const keys=new Set(t<380?['w']:['s'])
                        if(mode==='nitro' && t>=100 && t<200)keys.add('shift')
                        if(t>=300 && t<330)keys.add('d')
                        if(t>=315 && t<328)keys.add(' ')
                        if(t>=340 && t<355)keys.add('a')
                        const sample=observed&&kernProbe.before(driver,keys,1/120,course.id,roadPoint)
                        driveCar(driver,keys,1/120)
                        if(observed)kernProbe.after(sample,driver,roadPoint)
                        frames.push([driver.distance,driver.x,driver.v,driver.yaw,driver.gear,driver.driftPoints])
                        if(observed && t%32===31){
                            const deadline=performance.now()+5000
                            while(kernProbe.report().pending){
                                if(performance.now()>deadline)throw Error('Worker timeout')
                                await new Promise(resolve=>setTimeout(resolve,2))
                            }
                        }
                    }
                    return frames
                }
                const original=await run(false), measured=await run(true)
                return {mode,bend,start,identical:JSON.stringify(original)===JSON.stringify(measured),report:kernProbe.report()}
            },mode)
            console.log('driving',JSON.stringify(result))
            assert.ok(result.identical)
            assert.equal(result.report.ticks,bend?128:480)
            assert.ok(result.report.trackM>0 && Number.isFinite(result.report.maxDeltaM))
            assert.ok(result.report.maxDeltaM<0.05)
            if(mode==='nitro')assert.ok(result.report.features.boost>0 && result.report.nitro<35)
            if(bend)assert.ok(Math.abs(result.report.predictedLateralM)>0.01)
            else assert.ok(result.report.maxSlip>0.3 && result.report.features.drift>0)
        }
    }finally{await page.close()}
}
