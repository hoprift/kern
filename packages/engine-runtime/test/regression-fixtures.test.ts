// Recorded simulation fixtures against the WASM package, bit for bit. The same
// scripts run natively in crates/engine-wasm/src/regression.rs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNodeRuntime} from '../../../tools/node-runtime.ts'
import {checkFixture,firstDivergence,fixtureNames,NETWORK,parseExpected} from '../../../tools/regression-fixtures.ts'

const rt=await loadNodeRuntime()
for(const name of [...fixtureNames(),NETWORK])test('regression fixture '+name,()=>{
    const difference=checkFixture(rt,name)
    if(difference)assert.fail(difference)
})

test('failure names the first diverging checkpoint and field',()=>{
    const expected=parseExpected('# note\n\n@ a\nx 1\n\n@ b\nx 2\ny 3\ne.hash 01\n\n@ c\nx 4\n')
    const actual=structuredClone(expected)
    assert.equal(firstDivergence('t',expected,actual),undefined)
    actual[1].fields[1][1]='3.5'
    actual[1].fields[2][1]='02'
    actual[2].fields[0][1]='9'
    const text=firstDivergence('t',expected,actual)!
    assert.match(text,/checkpoint 2\/3 "b", field y: expected 3, got 3\.5, difference 5e-1/)
    assert.match(text,/also e\.hash: expected 01, got 02/)
    assert.doesNotMatch(text,/got 9/)
    actual.pop()
    assert.match(firstDivergence('t',expected,actual)!,/checkpoints or fields differ/)
})
