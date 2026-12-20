import test from 'node:test'
import assert from 'node:assert/strict'
import { lagoonGrid, lagoonDepth } from '../src/lagoon.ts'

test('lagoon samples are relative to sea level with two metres of tide headroom', () => {
    const bed = new Float32Array([14, 12, 10, 4, 0, -8])
    const depth = lagoonDepth(bed, 10)
    assert.deepEqual([...depth], [0, 0, 43, 170, 255, 255])
    assert.deepEqual(depth, lagoonDepth(bed.map(y => y - 10)))
})

test('camera-local lagoon grid remains ordered, centred and within 500 metres', () => {
    const grid = Array.from({length:161}, (_,i) => lagoonGrid(i/160 - .5))
    assert.equal(grid[0], -500)
    assert.equal(grid[80], 0)
    assert.equal(grid[160], 500)
    assert.ok(grid[81] < .5)
    assert.ok(grid.slice(1).every((x,i) => x > grid[i]))
})
