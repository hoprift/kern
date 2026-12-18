import { test } from 'node:test'
import assert from 'node:assert/strict'
import { correctionWeight, networkLink, playbackClock, retryDelay } from '../src/network60.ts'

test('wire capability and traffic counters belong to one socket',()=>{
    const link=networkLink()
    const sample={type:'input',race:1,seq:4,axis:.12,gas:1,brake:0,hand:false,nitro:true,fire:1}
    const full=link.encode(sample)
    assert.deepEqual(JSON.parse(full),sample)
    assert.equal(link.pong(40,1),40)
    assert.equal(link.pong(80,1),50)
    const compact=link.encode(sample)
    assert.deepEqual(JSON.parse(compact),['i1',1,4,.12,1,0,false,true,1])
    link.receive('€')
    assert.deepEqual(link.stats(),{rtt:50,samples:2,sent:full.length+compact.length,received:3,compact:true})
    link.reset()
    assert.equal(link.encode(sample),full)
    assert.equal(link.stats().samples,0)
})

test('shooting, inventory and reconnect messages stay intact',()=>{
    const link=networkLink()
    link.pong(30,1)
    for(const type of ['shot','resume','leave','setup']){
        const msg={type,round:4,sequence:9}
        assert.deepEqual(JSON.parse(link.encode(msg)),msg)
    }
    const inputs=[[1/60,.1,1,0,1,0,1,0,0]]
    const data=JSON.parse(link.encode({type:'pose',round:2,seq:4,index:1,stamp:200,x:1,y:0,z:0,yaw:3,pitch:.1,inputs,refill:true}))
    assert.equal(data.length,24)
    assert.deepEqual(data.slice(0,11),['p1',2,4,1,200,1,0,0,3,.1,inputs])
    assert.equal(data[23],true)
})

test('bounded reconnect delay and time-based corrections',()=>{
    assert.ok(retryDelay(0,1)<300)
    assert.ok(retryDelay(6,0)<retryDelay(6,1))
    assert.ok(retryDelay(100,1)<2100)
    assert.ok(correctionWeight(.016,.16,.18)<correctionWeight(.016,.01,.18))
    assert.ok(Math.abs(correctionWeight(1/60,1,6)**60-correctionWeight(1/144,1,6)**144)<1e-12)
})

// Ordered 20 Hz snapshots. Gaps model missing application updates, not raw TCP loss.
for(const [profile,lag,variation,skip] of [
    ['lan',2,0,0],['wifi',35,35,0],['mobile',90,75,11],['burst',55,110,7],
] as const) test('playback '+profile,()=>{
    const clock=playbackClock(55)
    let arrival=0,latest=-Infinity,cursor=-Infinity,fixed=0,adaptive=0,total=0
    const frames=[]
    for(let i=0;i<600;i++){
        if(skip&&i%skip===3)continue
        const stamp=i*50
        arrival=Math.max(arrival,stamp+lag+((i*37)%101)/100*variation)
        frames.push({stamp,arrival})
    }
    for(let now=lag;now<30000+lag;now+=10){
        while(frames.length&&frames[0].arrival<=now){
            const f=frames.shift()!
            latest=f.stamp
            clock.observe(f.stamp,f.arrival)
        }
        const at=clock.sample(now-lag)
        assert.ok(at>=cursor && at>=now-lag-115 && at<=now-lag-55)
        cursor=at
        if(now<lag+1000)continue
        if(now-lag-55>latest)fixed++
        if(at>latest)adaptive++
        total++
    }
    console.log({profile,fixed,adaptive,total})
    if(variation)assert.ok(adaptive<fixed)
    else assert.equal(adaptive,fixed)
    clock.reset()
    assert.equal(clock.sample(200),145)
})

test('packed movement negotiates per connection and never depends on earlier messages',()=>{
    const link=networkLink()
    link.pong(25,1,true)
    for(let i=0;i<144;i++){
        const frame=[.01,.003,.5,i%3-1,Math.floor(i/3)%3-1,...[1,2,4,8].map(bit=>Number(!!(Math.floor(i/9)&bit)))]
        const pose={type:'pose',inputs:[frame,[.02,...frame.slice(1)],[.01,2,...frame.slice(2)]]}
        const encoded=JSON.parse(link.encode(pose))
        assert.equal(encoded[0],'p2')
        assert.deepEqual(encoded[10],[[.01,.003,.5,i],.02,[.01,2,.5,i]])
    }
    assert.equal(JSON.parse(link.encode({type:'pose',inputs:[[0]]}))[0],'p1')
    link.reset()
    link.pong(10,1)
    assert.equal(JSON.parse(link.encode({type:'pose',inputs:[]}))[0],'p1')
})

test('stable playback saves delay and restores headroom on a burst without rewinding',()=>{
    const c=playbackClock(50,12)
    for(let t=0;t<=1000;t+=50){c.observe(t,t);c.sample(t)}
    assert.equal(c.sample(1000),962)
    c.observe(1050,1120)
    assert.ok(c.sample(1120)<=1070)
    const previous=c.sample(1120)
    c.observe(800,1200)
    assert.equal(c.sample(NaN),previous)
    assert.equal(c.sample(1080),previous)
    c.reset()
    assert.equal(c.sample(100),50)
})
