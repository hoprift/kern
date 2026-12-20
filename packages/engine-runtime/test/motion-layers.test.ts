import test from 'node:test'
import assert from 'node:assert/strict'
import { blendMotionLayers, createMotionMixer, solveLimbIK, createBoltMotion, chargePosture, collapseMotion, createShooterReplay, queueRacePose } from '../src/motion-layers.ts'
import { materialReaction, createMaterialReactions, createRoadSampler, createTrackReaction } from '../src/material-reactions.ts'
import { surfaceEffect } from '../src/feedback.ts'

const pose=(x:number):Parameters<typeof blendMotionLayers>[0]=>({
    arm:{position:[x,0,0],rotation:[0,0,0,1]},
    leg:{position:[x,0,0],rotation:[0,0,0,1]},
})

test('crossfade, masked additive deltas and shortest-arc quaternion blend',()=>{
    const motion=createMotionMixer(pose(0))
    motion.transition(2)
    const offset=pose(4)
    offset.arm.rotation=[0,0,0,-1]
    const mid=motion.sample(1,pose(10),[{pose:offset,weight:.5,additive:true,mask:{arm:1}}])
    assert.equal(mid.arm.position[0],7)
    assert.equal(mid.leg.position[0],5)
    assert.deepEqual(mid.arm.rotation,[0,0,0,1])
    motion.transition(1)
    assert.equal(motion.sample(.5,pose(11)).arm.position[0],8)
    assert.throws(()=>motion.sample(-1,pose(0)))
})

test('IK preserves bone lengths and clamps unreachable targets',()=>{
    const solve=(weight:number)=>solveLimbIK([0,0,0],[1,0,0],[1,1,0],[0,4,0],[0,0,2],weight)
    assert.deepEqual(solve(0).mid,[1,0,0])
    assert.ok(!solve(1).reached)
    for(const t of [.1,.5,1]){
        const {mid,end}=solve(t)
        assert.ok(Math.abs(Math.hypot(...mid)-1)<1e-6)
        assert.ok(Math.abs(Math.hypot(...mid.map((v,i)=>end[i]-v))-1)<1e-6)
    }
})

test('weapon pose respects empty hold-open, alternating slides and reload release',()=>{
    const dual=createBoltMotion(8,.8,false)
    assert.deepEqual(dual({fire:1,rightShot:false,ammo:2}),{actionZ:0,otherZ:4.5})
    assert.deepEqual(dual({ammo:0}),{actionZ:4.5,otherZ:4.5})
    assert.deepEqual(dual({ammo:0,reload:.9}),{actionZ:0,otherZ:0})
    const pump=createBoltMotion(4,.8,true)
    assert.equal(pump({},4.5).bolt,.5)
})

test('charge settles and collapse respects hull radius and floor',()=>{
    assert.equal(chargePosture(.2,false,0).pitch,-.21)
    const fall=collapseMotion({x:0,y:2,z:0,side:1,yaw:0,minY:0,maxY:2,radius:.4,floor:.5})
    assert.equal(fall(0).y,2)
    assert.ok(Math.abs(fall(5).y-.9)<1e-6)
    assert.equal(fall(5).alpha,0)
})

test('spectator clips interpolate across angular wrap and suppress live enemy views in teams',()=>{
    const replay=createShooterReplay()
    const state={you:1,mode:'solo',phase:'live',players:[{id:1,hp:0,team:1},{id:2,hp:1,team:2}]}
    replay.record(1,{yaw:0},0)
    replay.record(2,{yaw:3},0)
    replay.record(2,{yaw:-3},200)
    replay.killed({by:2,target:1},state,200)
    replay.update(state,200)
    const half=replay.update(state,292.5)
    assert.ok(half&&'pose' in half)
    assert.ok(Math.abs(half.pose!.yaw-Math.PI)<1e-6)
    assert.equal(replay.update({...state,mode:'2v2'},310),null)
})

test('race sample queue rejects stale frames and rebases after gaps',()=>{
    const c:Parameters<typeof queueRacePose>[0]={}
    for(const t of [50,100,95,150])queueRacePose(c,[t],t,t+10)
    assert.deepEqual(c.samples?.map(s=>s.stamp),[50,100,150])
    queueRacePose(c,[800],800,810)
    assert.equal(c.samples?.length,1)
})

test('reaction aliases, event scaling, impact styles and isolated game overrides',()=>{
    assert.equal(materialReaction('wet','slide').surface,surfaceEffect('wet'))
    assert.equal(materialReaction('steel_dark','impact').vfx.count,15)
    assert.equal(materialReaction('wood','impact').vfx.rim,0xe9a960)
    const source={wood:{cues:{step:'deck'},friction:.5,colors:[1]}}
    const react=createMaterialReactions(source)
    source.wood.colors[0]=7
    assert.deepEqual(react('wood','break').vfx.colors,[1])
    assert.equal(react('wood','step').audio.cue,'deck')
    assert.equal(react('wood','step').physics.friction,.5)
    assert.equal(materialReaction('wood','step').physics.friction,.85)
    assert.throws(()=>react('wood','impact',NaN))
    assert.throws(()=>createMaterialReactions({wood:{friction:-1}})('wood','step'))
})

test('one wet wheel pulls and crowd cheers respect cooldown',()=>{
    const route={wrap:(n:number)=>n,dirt:()=>false,inSector:()=>false,limits:()=>[-4,4],
        banking:()=>0,patchAt:()=>null,layout:{surface:'',grip:1},course:{id:'trial',zone:0}}
    const sample=createRoadSampler(route,{beach:(_,x)=>x>0,submerged:()=>true})
    const road=sample.roadContact(0,0,0)
    assert.equal(road.grip,.81)
    assert.equal(road.drag,9)
    assert.ok(road.pull>0)
    const cues:number[]=[]
    const reaction=createTrackReaction(gain=>cues.push(gain))
    reaction.frame(0,2,20,500,true,false)
    reaction.frame(1.1,1,30,500,true,false)
    assert.equal(cues.length,1)
})
