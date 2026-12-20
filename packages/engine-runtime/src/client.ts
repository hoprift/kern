import {frameBudget, framePacer} from './graphics.ts'

// The loader owns one instance per worker. Failed attempts never poison the cache.
export function runtimeLoader<T>(version:string, abi:number, load:()=>Promise<T>, expected:string, expectedAbi=1) {
    let pending:Promise<T>|undefined
    return () => pending ??= Promise.resolve().then(() => {
        if (version!==expected || abi!==expectedAbi) throw Error('Incompatible Kern runtime '+version+' ABI '+abi)
        return load()
    }).catch(error=>{pending=undefined; throw error})
}

export function gameLoop(frame:(now:number,dt:number)=>void, options:{
    minDelta?:number; maxDelta?:number; initial?:number
    fixedUpdate?:(step:number)=>void; hz?:number
}={}) {
    let last=options.initial, id=0, running=false, carry=0
    const step=1/(options.hz??60)
    if(!Number.isFinite(step)||step<=0)throw RangeError('Invalid tick rate')
    function tick(now:number) {
        const dt=Math.max(options.minDelta??0,Math.min(options.maxDelta??.1,(now-(last??now))/1000))
        last=now
        if(options.fixedUpdate){
            carry+=dt
            while(carry>=step){options.fixedUpdate(step); carry-=step}
        }
        frame(now,dt)
    }
    function run(now:number){tick(now); if(running)id=requestAnimationFrame(run)}
    return {tick, start(now?:number){
        if(running)return
        running=true
        if(now===undefined)id=requestAnimationFrame(run)
        else run(now)
    },stop(){running=false;cancelAnimationFrame(id);last=undefined;carry=0}}
}

export function frameStats(interval=500) {
    let start=performance.now(), count=0, fps=0
    function reset(now=performance.now()){start=now;count=0}
    return {reset, sample(now:number){
        count++
        if(now-start<interval)return undefined
        fps=Math.round(count*1000/(now-start))
        reset(now)
        return fps
    },get fps(){return fps}}
}

export function graphicsController(maxRatio:number) {
    const budget=frameBudget()
    let lastMode:string|undefined, lastCap:number|undefined
    return {
        due:framePacer(), reset:budget.reset,
        ratio:(scale:number,dpr=devicePixelRatio)=>Math.min(dpr,maxRatio)*scale,
        sample(now:number,goal:number,cap=0,mode?:string){
            if(mode!==lastMode||cap!==lastCap){budget.reset();lastMode=mode;lastCap=cap}
            return budget.sample(now,Math.min(goal,cap||Infinity))
        }
    }
}

// Structural interfaces let the host supply its renderer without bundling Three.
export function resizePass<S extends {x:number;y:number}>(renderer:{getDrawingBufferSize(size:S):unknown},target:{setSize(x:number,y:number):void},size:S){
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x,size.y)
}
export function compositePass<T>(renderer:{
    getRenderTarget():T|null;setRenderTarget(value:T|null):void;info:{autoReset:boolean}
},target:T,draw:()=>void,resolve:()=>void){
    const previous=renderer.getRenderTarget(),reset=renderer.info.autoReset
    try{
        renderer.setRenderTarget(target)
        draw()
        renderer.setRenderTarget(previous)
        renderer.info.autoReset=false
        resolve()
    }finally{
        renderer.info.autoReset=reset
        renderer.setRenderTarget(previous)
    }
}

export function audioMixer<K extends string>(ctx:AudioContext,output:AudioNode,keys:readonly K[],parent:Partial<Record<K,K>>={}){
    const master=ctx.createGain(), buses=Object.create(null) as Record<K,GainNode>
    master.connect(output)
    for(const key of keys)buses[key]=ctx.createGain()
    for(const key of keys)buses[key].connect(parent[key]?buses[parent[key]!]:master)
    return {master,buses,volume(key:K,value:number,time=.015){
        buses[key].gain.setTargetAtTime(value,ctx.currentTime,time)
    },dispose(){for(const key of keys)buses[key].disconnect();master.disconnect()}}
}

export function inputFocus(win:Window,clear:()=>void,signal?:AbortSignal,doc?:Document){
    let focused=true,resetAt=-Infinity
    function reset(){resetAt=performance.now();clear()}
    win.addEventListener('blur',()=>{focused=false;reset()},{signal})
    win.addEventListener('focus',()=>{focused=true;if(doc)reset()},{signal})
    if(doc){
        for(const name of ['pagehide','pageshow'])win.addEventListener(name,reset,{signal})
        for(const name of ['visibilitychange','pointerlockchange','pointerlockerror'])doc.addEventListener(name,reset,{signal})
    }
    return (event:Event)=>focused&&!doc?.hidden&&event.timeStamp>=resetAt-1&&event.timeStamp>=performance.now()-150
}

export function snapshotWindow<T extends {stamp:number}>(frames:T[],at:number){
    while(frames.length>1&&frames[1].stamp<=at)frames.shift()
    const [a,b]=frames
    return {a,b,fraction:b?Math.max(0,(at-a.stamp)/(b.stamp-a.stamp)):0,
        age:b?0:Math.max(0,at-a.stamp)/1000}
}
export function interpolatePose(out:Float64Array,a:ArrayLike<number>,b:ArrayLike<number>|undefined,t:number){
    for(let i=0;i<out.length;i++)out[i]=b?a[i]+(b[i]-a[i])*t:a[i]
}

export * from './prediction.ts'

// Read the last renderer counters, without changing its reset policy or adding passes.
export function performanceOverlay(renderer:{
    info:{render:{calls:number;triangles:number};memory:{textures:number;geometries:number}}
    domElement:HTMLCanvasElement
},enabled=false){
    if(!enabled)return
    const node=document.createElement('output')
    node.style.cssText='position:fixed;left:8px;top:8px;padding:8px;color:white;background:#10131ee6;white-space:pre;font:12px monospace;pointer-events:none;z-index:2147483646'
    document.body.append(node)
    const stats=frameStats()
    return {sample(now:number){
        const fps=stats.sample(now)
        if(fps===undefined)return
        const {render,memory}=renderer.info,{width,height}=renderer.domElement
        node.textContent=[fps+' FPS · '+width+'×'+height,
            render.calls+' calls · '+render.triangles+' triangles',
            memory.geometries+' geometries · '+memory.textures+' textures'].join('\n')
    },dispose(){node.remove()}}
}

export function graphicsContext(canvas:HTMLCanvasElement,lost:()=>void,restore:()=>void){
    const controller=new AbortController()
    const {signal}=controller
    let available=true
    canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault()
        available=false
        lost()
    },{signal})
    canvas.addEventListener('webglcontextrestored',()=>{
        restore()
        available=true
    },{signal})
    return {get available(){return available},dispose(){controller.abort()}}
}
