const dt=1/120
const fields=['distance','x','v','lateral','yaw','yawRate','steer','slip','lift']
const snapshot=c=>fields.map(k=>c[k])
function write(c,values){
    for(let i=0;i<fields.length;i++)c[fields[i]]=values[i]
}
export function createPilot(fail){
    let previous,accumulator=0
    let report={authority:'kern',reason:'idle',ticks:0}
    function reset(c,options){
        previous=undefined
        accumulator=0
        report={authority:'kern',reason:null,ticks:0,type:c.type,...options}
    }
    function begin(c){previous=snapshot(c)}
    function frame(c,seconds,step,running){
        if(report.authority==='stopped')return
        try{
            if(!Number.isFinite(seconds)||seconds<0)throw Error('Ungültige Framezeit')
            accumulator+=seconds
            while(accumulator+1e-10>=dt&&running()){
                accumulator=Math.max(0,accumulator-dt)
                step(dt)
                if(!fields.every(key=>Number.isFinite(c[key])))throw Error('Ungültiger Fahrzeugzustand')
                report.ticks++
            }
        }catch(error){
            report.authority='stopped'
            report.reason=error.message
            fail(error)
        }
    }
    function render(c,draw){
        if(!previous||report.authority==='stopped')return draw()
        const mix=Math.min(1,accumulator/dt)
        const saved=snapshot(c)
        try{
            write(c,saved.map((v,i)=>previous[i]+mix*(v-previous[i])))
            return draw()
        }finally{write(c,saved)}
    }
    return {reset,begin,frame,render,status:()=>({...report})}
}
