import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createComponents,canPlace,type ComponentDefinition} from '../src/components.ts'
import {buildingBox,createBuildingTools} from '../src/building.ts'
import {clearSegment,segmentHitsBody,selectMeleeTarget} from '../src/targeting.ts'

const definition:ComponentDefinition={
    version:1,id:'cave-v2',
    entities:{
        hero:{position:[0,0,0],attributes:{mana:3},inventory:{stone:5,hammer:1},abilities:['fire']},
        foe:{position:[0,0,2],attributes:{health:20,armor:2}},
    },
    recipes:{brick:{cost:{stone:2},tools:{hammer:1},output:{brick:1}}},
    abilities:{fire:{range:2,damage:5,armor:'armor',cooldown:1,spend:{mana:2},effect:{id:'burn',ticks:6}}},
    periodic:{burn:{damage:2,every:2}},
}
test('batch crafting accounts for catalysts and overflow before committing',()=>{
    const sim=createComponents(definition)
    const cmd={actor:'hero',type:'craft',recipe:'brick'} as const
    sim.dispatch({...cmd,batches:2})
    assert.deepEqual(sim.read().hero.inventory,{stone:1,hammer:1,brick:2})
    const before=sim.save()
    assert.throws(()=>sim.dispatch(cmd),/insufficient_items/)
    assert.throws(()=>sim.dispatch({...cmd,batches:Number.MAX_SAFE_INTEGER}))
    assert.deepEqual(sim.save(),before)
})
test('armor, mana, pulse boundaries and restore agree with single-tick advances',()=>{
    const sim=createComponents(definition)
    const fire={actor:'hero',type:'use',ability:'fire',target:'foe'} as const
    sim.advance(17)
    sim.dispatch(fire)
    assert.equal(sim.read().foe.attributes.health,17)
    sim.advance(20)
    const save=sim.save()
    assert.equal(save.entities.foe.attributes.health,15)
    assert.throws(()=>sim.dispatch(fire),/insufficient_attribute/)
    assert.deepEqual(sim.save(),save)
    const other=createComponents(definition,save)
    sim.advance(30)
    for(let i=21;i<=30;i++)other.advance(i)
    assert.equal(sim.read().foe.attributes.health,11)
    assert.deepEqual(sim.save(),other.save())
    assert.deepEqual(sim.read().foe.effects,{})
})
test('upright oriented placement checks both frames and all terrain corners',()=>{
    const p:[number,number,number]=[0,1,0],h:[number,number,number]=[2,1,.2]
    const boxes=[{position:[0,1,1] as typeof p,half:h}]
    assert.ok(canPlace(p,h,boxes))
    assert.ok(!canPlace(p,h,boxes,{yaw:Math.PI/2}))
    assert.ok(!canPlace(p,h,[],{terrain:{height:(x,z)=>x>1&&z<0?1:0,tolerance:.1}}))
    assert.ok(canPlace(p,h,[],{terrain:{height:()=>0,tolerance:0}}))
})
test('edge sockets, stacked floors, priority, salvage and fixture offsets',()=>{
    const t=createBuildingTools({
        dimensions:{floor:[3,.1,3],wall:[3,2,.1],chest:[1,1,1]},
        edge:a=>a==='wall',base:a=>a==='floor',aquatic:()=>false,boundary:()=>false,
        floor:'floor',roof:'roof',foundation:'base',frame:'frame',door:'door',interactive:['chest'],tile:3,grid:.25,
    })
    const a={x:0,y:0,z:0,type:'floor',yaw:0}
    const wall={...a,...t.socket('wall',0,1,0),y:.1,type:'wall'}
    const chest={...a,type:'chest',z:3}
    const state={player:a,buildings:[a,wall,chest]}
    assert.ok(t.carrying(state,a))
    assert.equal(t.nearby(state),chest)
    assert.equal(t.salvageTarget(state,0),wall)
    assert.equal(buildingBox(0,0,0,Math.PI/2)(1,1,1,1).z,-1)
})
test('attack arc filters behind, high and obstructed targets while segments hit swept bodies',()=>{
    const p={x:0,y:0,z:0},target={...p,z:-2}
    const visible=selectMeleeTarget([{...p,z:1},{...target,y:4},{...p,z:-1},target],{
        origin:p,reach:2,heading:0,pitch:0,body:()=>({height:1,radius:.2,half:.2}),
        clear:a=>clearSegment(p,a,1,(_x,_y,z)=>a.z===-1&&z<-.5)
    })
    assert.equal(visible,target)
    assert.ok(segmentHitsBody(p,{...p,z:-4},target,0,.2,.3))
    assert.ok(!segmentHitsBody(p,p,target,0,.2,.3))
})
