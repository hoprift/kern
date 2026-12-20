import test from 'node:test'
import assert from 'node:assert/strict'
import {createNavigation, planNpc, type FormaCells} from '../src/navigation.ts'

function graph(): FormaCells {
    return {
        format:'forma.nav.cells.1', cell:1,
        centers:[[0,0,0],[1,0,0],[0,0,1],[1,0,1],[0,3,0]],
        neighbors:[[2,1],[0,3],[0,3],[2,1],[]]
    }
}

test('Forma navigation stays on the correct floor and ignores later source mutations',()=>{
    const source=graph(), nav=createNavigation(source)
    source.centers[0][1]=100
    source.neighbors[0].length=0
    nav.center(0)[0]=100
    assert.equal(nav.nearest([0,0,0]),0)
    assert.equal(nav.nearest([0,3,0]),4)
    assert.equal(nav.nearest([0,1,0]),-1)
    assert.equal(nav.nearest([0,1,0],1),0)
    assert.deepEqual(nav.route(0,4),[])
    assert.deepEqual(nav.route(0,0),[0])
    assert.deepEqual(nav.route(0,3),[0,1,3])
    assert.deepEqual(nav.route(0,3,new Set([1])),[0,2,3])
    assert.deepEqual(nav.route(0,3,new Set([1,2])),[])
    assert.deepEqual(nav.route(0,3),[0,1,3])
})

test('planner prioritizes safety and perception, advances patrol only upon arrival',()=>{
    const nav=createNavigation(graph())
    const request={home:1,at:0,patrol:[0,3],heard:2,visibleEnemy:3}
    assert.equal(planNpc(nav,{...request,retreat:true}).task,'retreat')
    assert.equal(planNpc(nav,{...request,attackRange:2}).task,'attack')
    assert.equal(planNpc(nav,request).task,'chase')
    assert.equal(planNpc(nav,{...request,visibleEnemy:undefined}).task,'investigate')
    const patrol=planNpc(nav,{home:1,at:0,patrol:[0,3]})
    assert.equal(patrol.cursor,1)
    assert.deepEqual(patrol.next,[1,0,0])
    assert.equal(planNpc(nav,{home:1,at:3,patrol:[0,3],cursor:patrol.cursor}).cursor,0)
    assert.equal(planNpc(nav,{home:1,at:2}).task,'return')
    assert.equal(planNpc(nav,{home:1,at:1}).status,'arrived')
    assert.equal(planNpc(nav,{home:1,at:4}).status,'blocked')
})

test('malformed cells and invalid queries fail before traversal',()=>{
    for (const row of [[0],[1,1],[5],[],[-1],[1.2]]) {
        const g=graph()
        g.neighbors[0]=row
        assert.throws(()=>createNavigation(g),/NAV_/)
    }
    const nav=createNavigation(graph())
    assert.throws(()=>nav.nearest([0,NaN,0]),/NAV_QUERY/)
    assert.throws(()=>nav.route(-1,0),/NAV_ID/)
    assert.throws(()=>planNpc(nav,{home:0,at:1,cursor:-1}),/NPC_REQUEST/)
})

test('A* matches all-pairs shortest costs on a stepped surface',()=>{
    const width=7, n=width**2
    const g: FormaCells={format:'forma.nav.cells.1',cell:1,centers:[],neighbors:[]}
    for (let i=0;i<n;i++) {
        g.centers.push([i%width,(i*17%11)/20,Math.floor(i/width)])
        g.neighbors.push([])
        for (const j of [i-width,i%width?i-1:-1]) if (j>=0) {
            g.neighbors[i].push(j)
            g.neighbors[j].push(i)
        }
    }
    const nav=createNavigation(g)
    const length=(i:number,j:number)=>Math.hypot(1,g.centers[i][1]-g.centers[j][1])
    const costs=g.centers.map((_,i)=>g.centers.map((_,j)=>i===j?0:g.neighbors[i].includes(j)?length(i,j):Infinity))
    for (let k=0;k<n;k++) for (let i=0;i<n;i++) for (let j=0;j<n;j++)
        costs[i][j]=Math.min(costs[i][j],costs[i][k]+costs[k][j])
    for (let i=0;i<n;i++) for (let j=0;j<n;j++) {
        const path=nav.route(i,j)
        const cost=path.slice(1).reduce((sum,id,index)=>sum+length(path[index],id),0)
        assert.ok(Math.abs(costs[i][j]-cost)<1e-10)
    }
})
