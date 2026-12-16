import test from 'node:test'
import assert from 'node:assert/strict'
import { loadNodeRuntime } from '../../../tools/node-runtime.ts'
import { createKern, KERN_VERSION, TRANSFORM_STRIDE } from '../src/sdk.ts'

test('SDK rejects incompatible bridges before creating a scene', async () => {
    const { wasm } = await loadNodeRuntime()
    await assert.rejects(createKern({ ...wasm, kern_abi: () => 0 }), /Incompatible/)
    await assert.rejects(createKern({ ...wasm, transform_stride: () => 3 }), /Incompatible/)
})
test('independent sessions and isolated replay verification', async () => {
    const { wasm } = await loadNodeRuntime()
    const sdk = await createKern(wasm)
    assert.equal(sdk.version, KERN_VERSION)
    const a = sdk.open({ scene: 'character' }),
        b = sdk.open({ scene: 'racing' })
    try {
        a.record()
        a.start()
        for (let i = 0; i < 60; i++)
            assert.equal(a.frame(1 / 60, { x: 0, y: 1, actions: 0 }).stride, TRANSFORM_STRIDE)
        const bytes = a.save()
        assert.deepEqual(sdk.verify(bytes), { tick: a.tick, hash: a.hash })
        assert.throws(() => sdk.verify(bytes.slice(0, 8)))
        assert.equal(b.tick, 0)
        b.start()
        b.frame(1 / 60)
        assert.equal(b.tick, 1)
    } finally {
        a.dispose()
        b.dispose()
    }
})
