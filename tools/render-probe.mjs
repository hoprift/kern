// Local Vite instrumentation only. No instrumentation is shipped to either game.
export function renderProbe(race,variant,parts){
 const toggles={
  wheels:['car.js','if(batch)instances=wheelBatches','if(false)instances=wheelBatches'],
  decor:['forma-car.js','for(const group of [spoiler,fins,...Object.values(patterns)])batchParts(group)',''],
  cull:['graphics.js','if(!sun.castShadow&&!clip.intersectsSphere(bounds))','if(false)'],
  warm:['main.js','if(selection===player)renderer.compileAsync','if(false)renderer.compileAsync']
 }
 if(variant&&(!race||!Object.hasOwn(toggles,variant)))throw Error('Invalid Racing comparison')
 return {name:'renderer-analysis',enforce:'pre',transform(code,id){
  const toggle=toggles[variant]
  if(toggle&&id.endsWith('/'+toggle[0])){
   if(!code.includes(toggle[1]))throw Error('Missing feature hook: '+variant)
   code=code.replace(toggle[1],toggle[2])
  }
  if(parts&&id.endsWith('/main.js')){
   const hooks=race?[
    ['function frame(now){','simulation'],['function render(dt){','presentation'],[' animate(mode===','scenery'],[' puffs(driver,','effectsHud'],[' visuals.update(dt,driver','preDraw']
   ]:[
    ['function animate(dt,drawFrame){','simulation'],['    updateTargets(targets,','targets'],['  const blocked=outside','animation'],['  hitEffects.update(dt,camera)','effectsHud'],['  graphics.draw(world','preDraw']
   ]
   for(const [anchor,name] of hooks){
    if(!code.includes(anchor))throw Error('Missing timer hook '+anchor)
    const mark='window.probe.mark("'+name+'");'
    code=code.replace(anchor,anchor.endsWith('{')?anchor+mark:mark+anchor)
   }
   code=code.replace(/const renderer=new T.WebGLRenderer[^\n]+/,line=>line+'\nwindow.probe.attach(renderer)')
  }
  return code
 }}
}

export function installProbe(){
 let total={},pending=[],last,label,bytes=0,invalid=0
 const proto=WebGL2RenderingContext.prototype,upload=proto.bufferSubData
 proto.bufferSubData=function(target,offset,data,start=0,length){
  if(window.measureGPU)bytes+=(length||data.length-start)*(data.BYTES_PER_ELEMENT||1)
  return upload.apply(this,arguments)
 }
 function add(key,ms){
  const entry=total[key]??={sum:0,count:0}
  entry.sum+=ms
  entry.count++
 }
 function mark(name){
  if(!window.measureGPU){label=null;return}
  const now=performance.now()
  if(label)add(label,now-last)
  label=name
  last=now
 }
 function attach(renderer){
  const render=renderer.render,g=renderer.getContext(),ext=g.getExtension('EXT_disjoint_timer_query_webgl2')
  let nested=false
  renderer.render=function(scene,camera){
   if(!window.measureGPU||nested)return render.apply(this,arguments)
   nested=true
   const name=camera.isOrthographicCamera?'post':label==='afterDraw'?'hands':'world'
   if(ext){
    if(g.getParameter(ext.GPU_DISJOINT_EXT)){
     invalid++
     for(const {q} of pending)g.deleteQuery(q)
     pending=[]
    }
    while(pending.length&&g.getQueryParameter(pending[0].q,g.QUERY_RESULT_AVAILABLE)){
     const item=pending.shift()
     add(item.name+'Gpu',g.getQueryParameter(item.q,g.QUERY_RESULT)/1e6)
     g.deleteQuery(item.q)
    }
   }
   const q=ext&&pending.length<32?g.createQuery():null
   if(q)g.beginQuery(ext.TIME_ELAPSED_EXT,q)
   mark(name)
   try{return render.apply(this,arguments)}finally{
    mark('afterDraw')
    if(q){g.endQuery(ext.TIME_ELAPSED_EXT);pending.push({q,name})}
    nested=false
   }
  }
 }
 window.probe={attach,mark,report:n=>({invalid,uploadBytes:bytes/n,components:Object.fromEntries(Object.entries(total).filter(([key])=>key!=='afterDraw').map(([key,v])=>[key,{ms:v.sum/v.count,count:v.count}]))})}
}
