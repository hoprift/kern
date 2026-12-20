import { test } from 'node:test'
import assert from 'node:assert/strict'
import { environmentDefaults, environmentProfile, gradeGLSL } from '../src/sdk.ts'

test('style resolution preserves authored zeros and sanitizes invalid values', () => {
    const source = Object.freeze({preset: 'tropical', sunIntensity: 0, contrast: 4, exposure: NaN, wind: -1,
        shallowColor: '#0aAB12', shadowColor: 'blue', bloom: 2})
    const style = environmentDefaults(source)
    assert.equal(style.sunIntensity, 0)
    assert.equal(style.contrast, 2)
    assert.equal(style.exposure, 1.06)
    assert.equal(style.wind, 0)
    assert.equal(style.shallowColor, '#0aAB12')
    assert.equal(style.shadowColor, '#b7deff')
    assert.equal(style.bloom, 1)
    style.saturation = 2
    assert.equal(environmentDefaults(source).saturation, 1.09)
    assert.deepEqual(environmentDefaults(null), environmentDefaults({}))
})

test('quality budgets are independent of saved styles', () => {
    const style = environmentDefaults({preset:'golden'})
    const levels = ['low', 'medium', 'high', 'ultra'].map(q => environmentProfile(style, q))
    assert.deepEqual(levels.map(v=>v.shadowSize), [0,1024,2048,4096])
    assert.deepEqual(levels.map(v=>v.caustics), [0,.7,1,1])
    assert.deepEqual(levels.map(v=>v.bloom), [0,0,.13*.85,.21*.85])
    assert.deepEqual(environmentProfile(style,'invalid'), levels[1])
    assert.ok(levels.every(v=>v.sunColor===style.sunColor && v.exposure===style.exposure))
    assert.equal(style.bloom,.85)
    assert.match(gradeGLSL,/vec3 kernGrade\(/)
})
