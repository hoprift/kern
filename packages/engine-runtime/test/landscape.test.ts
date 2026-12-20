import test from 'node:test'
import assert from 'node:assert/strict'
import {shadeFoliage,shadeLandscape} from '../src/landscape.ts'

function surface() {
    return {
        uniforms:{} as Record<string,{value:unknown}>,
        vertexShader:'#include <begin_vertex>',
        fragmentShader:'#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <lights_fragment_end>'
    }
}

test('landscape retains host uniforms and hooks exactly once',()=>{
    const shader=surface(), settings={value:[0,1,1,.6]}
    shadeLandscape(shader,settings)
    shadeLandscape(shader,{value:[]})
    assert.equal(shader.uniforms.kernLand,settings)
    assert.equal(shader.fragmentShader.match(/float kWet/g)?.length,1)
    assert.ok(shader.fragmentShader.indexOf('roughnessFactor = mix')>shader.fragmentShader.indexOf('#include <roughnessmap_fragment>'))
})

test('leaves use stable placement and a live wind reference',()=>{
    const shader=surface(), breeze={x:1,y:.03}
    shadeFoliage(shader,breeze,{value:1})
    assert.equal(shader.uniforms.kernBreeze.value,breeze)
    assert.match(shader.vertexShader,/instanceMatrix\[3\]/)
    assert.doesNotMatch(shader.vertexShader,/gl_InstanceID/)
    assert.match(shader.fragmentShader,/#if NUM_DIR_LIGHTS > 0/)
})

test('special passes without a diffuse colour hook are unchanged',()=>{
    const shader={...surface(),fragmentShader:'void main(){}'}
    const copy=structuredClone(shader)
    shadeLandscape(shader,{value:[]})
    shadeFoliage(shader,{},{value:1})
    assert.deepEqual(shader,copy)
})
