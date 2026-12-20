import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createComponents, type ComponentDefinition} from '../src/components.ts'
import {createBagTools,type Bag} from '../src/bag.ts'

const definition:ComponentDefinition={
    version:1,id:'camp.1',
    entities:{
        player:{position:[0,0,0],attributes:{health:10},slots:1,abilities:['strike']},
        chest:{position:[2,0,0],half:[1,1,1],inventory:{wood:3,ore:1},interaction:{action:'open',range:2}},
        beast:{position:[0,0,1],attributes:{health:5}}
    },
    recipes:{club:{station:'open',cost:{wood:3},output:{club:1}}},
    abilities:{strike:{range:2,cooldown:10,damage:3,effect:{id:'slow',ticks:5}}}
}
test('slot reservation and station access are atomic',()=>{
    const game=createComponents(definition)
    const actor='player',target='chest'
    assert.equal(game.dispatch({type:'interact',actor,target,take:{wood:3}}).action,'open')
    const before=game.save()
    assert.throws(()=>game.dispatch({type:'interact',actor,target,take:{ore:1}}),/inventory_full/)
    assert.deepEqual(game.save(),before)
    game.dispatch({type:'move',actor,position:[-1,0,0]})
    assert.throws(()=>game.dispatch({type:'craft',actor,recipe:'club',station:target}),/out_of_range/)
    const restored=createComponents(definition,JSON.parse(JSON.stringify(before)))
    restored.dispatch({type:'craft',actor,recipe:'club',station:target})
    assert.deepEqual(restored.read().player.inventory,{club:1})
    assert.equal(game.canPlace([0,0,0],[1,1,1]),true)
    assert.equal(game.canPlace([1,0,0],[1,1,1]),false)
})
test('absolute fixed tick expiry survives restore',()=>{
    const game=createComponents(definition)
    const hit={type:'use',ability:'strike',actor:'player',target:'beast'} as const
    game.dispatch(hit)
    const restored=createComponents(definition,game.save())
    for(const g of [game,restored]){
        g.advance(5)
        assert.deepEqual(g.read().beast.effects,{})
        assert.throws(()=>g.dispatch(hit),/cooldown/)
        g.advance(10)
        g.dispatch(hit)
        assert.equal(g.read().beast.attributes.health,0)
        assert.throws(()=>g.advance(9))
    }
    assert.deepEqual(game.save(),restored.save())
})
test('invalid inputs do not mutate inventory',()=>{
    const game=createComponents(definition)
    const before=game.save()
    const invalid:Record<string,number>[]=[{wood:-1},{wood:0},{wood:Infinity},{wood:1.2},{constructor:1}]
    for(const take of invalid){
        assert.throws(()=>game.dispatch({type:'interact',actor:'player',target:'chest',take}))
    }
    assert.deepEqual(game.save(),before)
    assert.throws(()=>createComponents(definition,{...before,id:'camp.2'}))
})
test('bags split, respect station requirements and reserve output before tool wear',()=>{
    const tools=createBagTools({wood:{stack:4},axe:{stack:1,durability:2},plank:{stack:1}},
        [{id:'plank',cost:{wood:1},station:'bench',tool:'axe'}])
    const bag:Bag=[null,null]
    assert.ok(tools.add(bag,'axe'))
    assert.ok(tools.add(bag,'wood',4))
    const before=structuredClone(bag)
    assert.equal(tools.craft(bag,'plank',['bench']),false)
    assert.deepEqual(bag,before)
    const chest:Bag=[null]
    assert.ok(tools.transfer(bag,1,chest,0,true))
    assert.equal(tools.count(chest,'wood'),2)
    assert.ok(tools.remove(bag,'wood'))
    assert.equal(tools.canCraft(bag,'plank'),false)
    assert.ok(tools.craft(bag,'plank',['bench']))
    assert.equal(bag[0]?.durability,1)
    assert.ok(tools.validBag(bag,2))
})
