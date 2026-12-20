import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createComponents,type ComponentDefinition} from '../src/components.ts'
import {createDevices,mechanicsFor,produceChain,growCrop} from '../src/mechanics.ts'
import {waterChannel,createHarvestTools} from '../src/terrain-traversal.ts'

test('harvest, consume and regrow across restore without duplicating inventory',()=>{
  const def:ComponentDefinition={
    version:1,id:'orchard',entities:{
      hero:{position:[0,0,0],attributes:{hunger:98}},
      tree:{position:[1,0,0],interaction:{action:'pick',range:2},inventory:{apple:2},regrow:{ticks:3}}
    },consumables:{apple:{attribute:'hunger',amount:5,max:100}}
  }
  const game=createComponents(def)
  const pick={actor:'hero',type:'interact',target:'tree',take:{apple:1}} as const
  game.dispatch(pick)
  assert.deepEqual(game.advance(5),[])
  game.dispatch(pick)
  game.dispatch({actor:'hero',type:'consume',item:'apple'})
  assert.throws(()=>game.dispatch({actor:'hero',type:'consume',item:'apple'}),/attribute_full/)
  const restored=createComponents(def,game.save())
  assert.deepEqual(restored.advance(7),[])
  assert.deepEqual(restored.advance(10),[{type:'regrow',target:'tree',tick:8}])
  assert.deepEqual(restored.advance(20),[])
  assert.equal(restored.read().tree.inventory.apple,2)
  assert.equal(restored.read().hero.inventory.apple,1)
  assert.equal(restored.read().hero.attributes.hunger,100)
})

test('cross-genre chains roll back a failed production step',()=>{
  const kit=mechanicsFor('rpg','tycoon','survival','adventure')
  const def:ComponentDefinition={id:'mill',version:1,entities:{m:{position:[0,0,0],inventory:{grain:1}}},
    recipes:{grind:{cost:{grain:1},output:{flour:1}},bake:{cost:{flour:1},output:{bread:1}}}}
  const save=kit.createComponents(def).save()
  assert.throws(()=>kit.produceChain(def,save,'m',[{recipe:'grind'},{recipe:'bake',batches:2}]))
  assert.deepEqual(save.entities.m.inventory,{grain:1})
  assert.deepEqual(produceChain(def,save,'m',[{recipe:'grind'},{recipe:'bake'}]).entities.m.inventory,{bread:1})
  assert.deepEqual(growCrop({dt:4,growthTime:10,greenhouse:true,frozen:true,water:2}),{water:0,growth:3,progress:.3})
})
test('device ownership, switches, destruction, repair, movement and restore',()=>{
  const position:[number,number,number]=[0,0,0]
  const at={position,range:1}
  const defs={key:{...at,kind:'switch' as const},gate:{...at,kind:'door' as const,requires:['key']},
    box:{...at,kind:'grabbable' as const},torch:{...at,kind:'destructible' as const,health:5}}
  const game=createDevices('test',defs)
  const action={position,actor:'p',verb:'use' as const}
  assert.throws(()=>game.dispatch({...action,target:'gate'}))
  game.dispatch({...action,target:'key'})
  game.dispatch({...action,target:'gate'})
  game.dispatch({...action,target:'box'})
  game.dispatch({...action,target:'torch',verb:'ignite'})
  game.move('box',[5,0,0])
  const restored=createDevices('test',defs,game.save())
  assert.equal(restored.save().devices.gate.active,true)
  assert.throws(()=>restored.dispatch({...action,target:'box',actor:'q',verb:'throw',impulse:[0,5,0]}))
  restored.dispatch({...action,target:'box',verb:'throw',impulse:[0,5,0]})
  assert.deepEqual(restored.advance(5),['torch'])
  restored.dispatch({...action,target:'torch',verb:'repair',amount:3})
  assert.equal(restored.save().devices.torch.health,3)
})
test('water and marker lookup use bounds, height and respawn timers',()=>{
  assert.equal(waterChannel({sea:0,rivers:[[[0,1,0,2],[5,1,0,2]]]},1,0)?.surface,.65)
  const markers=[{x:1,y:0,z:0,id:'a',type:'apple'},{x:2,y:0,z:0,id:'b',type:'apple'}]
  const tools=createHarvestTools({apple:{delay:4}})
  assert.equal(tools.nearest({player:{x:0,y:0,z:0},elapsed:1,resources:{a:4}},{markers})?.id,'b')
})
