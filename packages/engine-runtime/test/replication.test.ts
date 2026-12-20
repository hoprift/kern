import test from 'node:test'
import assert from 'node:assert/strict'
import {createReplicaClient, createReplicaHost, type ReplicaState} from '../src/replication.ts'

const fields = { attributes: ['health'], effects: ['burn'] }
const host = () => createReplicaHost('room.1', fields)
const client = () => createReplicaClient('room.1', fields)
const initial = (): ReplicaState => ({
    hero: {position: [0, 0, 0], attributes: {health: 100, xp: 5}, inventory: {gold: 9}, effects: {burn: 2}},
    tree: {position: [2, 1, 0]}
})

test('server filters private data and sends only changed groups plus births and removals', () => {
    const server = host(), viewer = client(), state = initial()
    assert.throws(() => server.snapshot())
    const packet = server.publish(0, state)
    assert.deepEqual(packet.changes.hero, {position:[0,0,0], attributes:{health:100}, effects:{burn:2}})
    assert.equal(viewer.receive(JSON.parse(JSON.stringify(packet))), 'applied')
    delete state.tree
    state.hero.attributes = {health: 95}
    state.hero.effects = {}
    state.npc = {position: [4, 2, 0]}
    const delta = server.publish(3, state)
    assert.deepEqual(delta.changes, {tree:null, hero:{attributes:{health:95}, effects:{}}, npc:state.npc})
    assert.equal(viewer.receive(delta), 'applied')
    assert.deepEqual(viewer.sample(), server.snapshot().changes)
    state.hero.inventory = {gold: 88}
    assert.deepEqual(server.publish(6, state).changes, {})
})

test('late join, packet loss, duplicate, reordered snapshots and streams', () => {
    const server = host(), observer = client(), state = initial()
    const first = server.publish(0, state)
    const update = server.publish(2, state)
    assert.equal(observer.receive(update), 'gap')
    assert.equal(observer.receive(server.snapshot()), 'applied')
    assert.equal(observer.receive(update), 'stale')
    assert.equal(observer.receive(first), 'stale')
    server.publish(4, {})
    const later = server.publish(6, {new:state.hero})
    assert.equal(observer.receive(later), 'gap')
    assert.equal(observer.tick, 2)
    assert.equal(observer.receive({...later,stream:'room.2'}), 'invalid')
    assert.equal(observer.receive(server.snapshot()), 'applied')
    assert.deepEqual(observer.sample(4), server.snapshot().changes)
})

test('interpolates positions in tick space and isolates all callers', () => {
    const server = host(), viewer = client(), state = initial()
    const p = server.publish(20, state)
    viewer.receive(p)
    p.changes.hero!.position = [999,0,0]
    state.hero.position = [6,4,-2]
    state.hero.attributes = {health: 0}
    delete state.tree
    viewer.receive(server.publish(26, state))
    const halfway = viewer.sample(23)
    assert.deepEqual(halfway.hero.position, [3,2,-1])
    assert.equal(halfway.hero.attributes!.health, 100)
    assert.ok(halfway.tree)
    halfway.hero.position = [2,2,2]
    assert.deepEqual(viewer.sample(20).hero.position, [0,0,0])
    assert.deepEqual(viewer.sample(27), server.snapshot().changes)
    assert.throws(() => viewer.sample(NaN))
})

test('invalid input cannot advance a tick or partially apply a packet', () => {
    const server = host(), viewer = client(), state = initial()
    viewer.receive(server.publish(1, state))
    assert.throws(() => server.publish(1, {}))
    assert.throws(() => server.publish(2, {x:{position:[NaN,0,0]}}))
    assert.throws(() => server.publish(2, Object.fromEntries(Array.from({length:513}, (_,i)=>[i,state.hero]))))
    assert.throws(() => createReplicaHost('x', {inventory:['__proto__']}))
    const good = server.publish(2, state)
    for (const patch of [
        {attributes:{xp: 80}}, {inventory:{}}, {effects:{burn:Infinity}}, {attributes:{health:'5'}},
        {position:[1]}, {position:[0,1,NaN]}, {position:null}, {}, false
    ]) {
        assert.equal(viewer.receive({...good, changes:{tree:null,hero:patch}}),'invalid')
    }
    assert.equal(viewer.receive({...good,changes:JSON.parse('{"__proto__":{"position":[1,2,3]}}')}),'invalid')
    assert.equal(viewer.receive({...good,changes:{unknown:{effects:{burn:2}}}}),'invalid')
    assert.equal(viewer.receive({...good,base:2}), 'invalid')
    assert.equal(viewer.tick,1)
    assert.ok(viewer.sample().tree)
    assert.equal(viewer.receive(good),'applied')
})

test('component commands replicate to independent public and private observers', async () => {
    const {createComponents} = await import('../src/components.ts')
    const game = createComponents({version:1,id:'game',entities:{
        hero:{position:[0,0,0]}, chest:{position:[1,0,0],inventory:{coin:2}, interaction:{action:'open',range:2}}
    }})
    const publicHost = createReplicaHost('match.1'), publicView = createReplicaClient('match.1')
    const personal = {inventory:['coin']}
    const privateHost = createReplicaHost('hero.1',personal), privateView = createReplicaClient('hero.1',personal)
    for (let tick = 0; tick <= 3; tick++) {
        game.advance(tick)
        if (tick === 1) game.dispatch({actor:'hero',type:'interact',target:'chest',take:{coin:1}})
        game.dispatch({actor:'hero',type:'move',position:[tick,0,0]})
        const state = game.read()
        assert.equal(publicView.receive(publicHost.publish(tick,state)), 'applied')
        assert.equal(privateView.receive(privateHost.publish(tick,{hero:state.hero})), 'applied')
    }
    assert.deepEqual(publicView.sample().hero,{position:[3,0,0]})
    assert.deepEqual(privateView.sample(),{hero:{position:[3,0,0], inventory:{coin:1}}})
})
