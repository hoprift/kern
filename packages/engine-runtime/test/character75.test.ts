import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNodeRuntime } from '../../../tools/node-runtime.ts';
import { CHARACTER_ACTION as action, readCharacter, type CourseStart } from '../src/character.ts';
import { buildReplayScene, encodeMeta, runReplay, type ReplayMeta } from '../src/replay.ts';

const runtime = await loadNodeRuntime();
const mode = action.directional | action.variableJump;

for (const tickRate of [60, 120]) {
  for (const courseStart of ['standard','stairs','slope','shuttle'] as CourseStart[]) {
    test(courseStart + ' controller and playback at ' + tickRate + ' Hz', () => {
      const meta: ReplayMeta = { format:'engine-replay', version:1, scene:'character', courseStart, tickRate };
      const { engine, characterId } = buildReplayScene(runtime, meta);
      const raw = engine.raw;
      try {
        raw.start_recording(encodeMeta(meta), 30);
        const rider = courseStart === 'shuttle';
        let stepped = false;
        for (let i=0; i<(rider ? 3 : 1)*tickRate; i++) {
          raw.set_input(0, rider ? 0 : 1, mode);
          raw.step();
          stepped ||= readCharacter(raw, characterId!)!.stepped;
        }
        const [x,y,z] = raw.entity_info(characterId!);
        const state = readCharacter(raw,characterId!)!;
        assert.ok(state.grounded, courseStart + ' ' + y);
        if (rider) {
          assert.ok(Math.abs(raw.shuttle_z()! - 6) < .001 && Math.abs(z-6)<.05);
          raw.set_input(0,0,mode | action.jump);
          raw.step();
          raw.set_input(0,0,mode);
          for (let j=0; j<tickRate/5; j++) raw.step();
          assert.ok(Math.abs(raw.entity_info(characterId!)[2]-z)<.05);
          assert.ok(Math.abs(raw.shuttle_z()!-z)>.3);
        } else if (courseStart === 'stairs') {
          assert.ok(stepped && y >= 1, String(y));
        } else if (courseStart === 'slope') {
          assert.ok(y>.5 && state.groundNormal[1]<.99);
          const ptr = raw.sync_feet(x,z-.1,x,z+.1,y);
          const sample = new Float32Array(runtime.memory.buffer, ptr, 8);
          assert.ok(sample[0]>sample[4] && sample[2]>.9);
        } else {
          assert.ok(state.velocity[2]<-3);
          raw.set_input(0,-1,mode);
          for (let j=0; j<tickRate/5; j++) raw.step();
          assert.ok(readCharacter(raw,characterId!)!.velocity[2]>0);
        }
        const result = runReplay(runtime, raw.stop_recording());
        assert.equal(result.ok,true, JSON.stringify(result.divergence));
        assert.equal(result.finalHash,raw.state_hash());
      } finally { engine.dispose(); }
    });
  }
}
