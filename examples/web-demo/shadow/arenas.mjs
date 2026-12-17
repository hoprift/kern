// Run the game's own movement module against the pinned exports, without opening a party.
import assert from 'node:assert/strict'
export async function checkArenas(browser,origin){
    const page=await browser.newPage()
    try {
        await page.route(origin+'arena-probe',r=>r.fulfill({contentType:'text/html',
            body:'<!doctype html><script src="/__kern32/client.js" data-game="shooter"></script>'}))
        await page.goto(origin+'arena-probe')
        assert.equal(await page.evaluate(()=>kernProbe.report().status),'off')
        await page.evaluate(()=>kernProbe.start())
        await page.waitForFunction(()=>kernProbe.report().status==='ready')
        for(const map of ['momiji','frostwerk']){
            for(const action of ['wall','mantle','slide','stack','roof','floating']){
                const result=await page.evaluate(async ({map,action})=>{
                    const {createMovement}=await import('/movement.js')
                    const pack=await (await fetch('/worlds/'+map+'/colliders.json')).json()
                    const boxes=pack.colliders.map(({shape,trigger,yaw,q,tilt,c,s})=>{
                        if(shape!=='box'||trigger||yaw||q||tilt)throw Error('Unsupported map revision')
                        const [x,y,z]=c,[a,b,d]=s.map(n=>n/2)
                        return {min:{x:x-a,y:y-b,z:z-d},max:{x:x+a,y:y+b,z:z+d}}
                    })
                    const cover=boxes.find(({min,max})=>Math.abs(min.y)<0.001&&max.y>0.8&&max.y<1.6&&
                        max.x-min.x>=2&&max.z-min.z>=0.9&&max.z<19)
                    if(!cover)throw Error('Missing low cover')
                    // Modify only in-memory fixtures, keeping the pinned world untouched.
                    if(action==='stack'){
                        const cut=cover.max.y/2
                        boxes.push({min:{...cover.min},max:{...cover.max,y:cut}})
                        cover.min.y=cut
                    }
                    if(action==='roof')boxes.push({min:{...cover.min,y:cover.max.y+1.55},
                        max:{...cover.max,y:cover.max.y+1.75}})
                    if(action==='floating')cover.min.y=.55
                    const jumping=['mantle','stack','roof','floating'].includes(action)
                    const run=async observed=>{
                        const actor=createMovement(boxes,-21)
                        actor.position.set((cover.min.x+cover.max.x)/2,0,cover.max.z+0.4)
                        const keys=new Set(['KeyW'])
                        if(action==='slide'){
                            actor.position.set(0,0,17)
                            keys.add('ShiftLeft')
                        }
                        if(jumping)keys.add('Space')
                        const path=[]
                        for(let i=0;i<60;i++){
                            if(action==='slide' && i===28)keys.add('KeyC')
                            if(action==='slide' && i===54)keys.clear()
                            const sample=observed&&kernProbe.before(actor,keys,1/120,map,boxes,0,0)
                            actor.update(1/120,keys,0)
                            if(observed)kernProbe.after(sample,actor)
                            path.push([...actor.position.toArray(),...actor.velocity.toArray(),actor.mantle,actor.slide])
                            if(jumping)keys.clear()
                        }
                        return path
                    }
                    const original=await run(false), measured=await run(true)
                    return {identical:JSON.stringify(original)===JSON.stringify(measured),
                        stopped:measured.at(-1)[2]>=cover.max.z+0.339, climbed:measured.some(r=>r[6]>0)}
                },{map,action})
                await page.waitForFunction(()=>kernProbe.report().pending===0)
                const report=await page.evaluate(()=>kernProbe.report())
                console.log(map,action,JSON.stringify({result,report}))
                assert.ok(result.identical)
                if(action==='wall')assert.ok(result.stopped)
                if(action==='roof'||action==='floating')assert.ok(!result.climbed && !report.features.mantle)
                if(action==='mantle'||action==='stack')assert.ok(result.climbed && report.features.mantle>0)
                if(action==='slide')assert.ok(report.features.slide>0)
                assert.equal(report.status,'running')
                assert.equal(report.ticks,60)
                assert.equal(report.groundDifferences,0)
                assert.equal(report.context,map)
                assert.ok(report.maxDeltaM<0.001)
            }
        }
    }finally{await page.close()}
}
