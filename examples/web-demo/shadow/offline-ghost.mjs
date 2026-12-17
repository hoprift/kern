function ghostStep(row){
    if(!globalThis.kernRace.raceStage(8,row))throw Error('Ungültige Ghost-Daten')
}
export function lapRecorder(driver,length){
    const frames=[],start=driver.lapTimes.length*length,row=new Float64Array(24)
    function sample(mode,time,d){
        if(frames.length>=limit)return
        row.set([mode,0,frames.at(-1)?.[0]??0,0,time,d])
        fields.forEach((key,i)=>row[6+i]=driver[key]??0)
        ghostStep(row)
        if(row[1]===2)frames.pop()
        if(row[1])frames.push(Array.from(row.subarray(4,14)))
    }
    sample(0,0,0)
    return {
        update(){sample(1,driver.time-driver.lastLap,driver.distance-start)},
        finish(time){
            if(frames.length>=limit)return
            sample(2,time,length)
            if(frames.length>=2)return {type:driver.type,length,time,frames}
        }
    }
}
const playback=new Float64Array(24)
export function ghostPose(lap,time){
    if(time<0||time>lap.time)return
    const frames=lap.frames,ms=time*1000
    let low=0,high=frames.length-1
    while(high-low>1){
        const mid=(low+high)>>1
        if(frames[mid][0]<=ms)low=mid
        else high=mid
    }
    playback.set([3,time])
    playback.set(frames[low],4);playback.set(frames[high],14)
    ghostStep(playback)
    const pose={distance:playback[5],landing:0,time}
    fields.forEach((key,i)=>pose[key]=playback[6+i])
    return pose
}
export function betterLap(time,previous){
    const p=new Float64Array(24)
    p.set([4,0,time,previous??0]);ghostStep(p)
    return !!p[1]
}
