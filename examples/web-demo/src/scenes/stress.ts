import * as THREE from 'three';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { numberInput, row, section, selectInput } from '../ui.ts';
import { arenaBorder } from './foundation.ts';
import type { DemoScene, SceneContext, SceneDefinition } from './types.ts';

import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { InstanceBatches } from '@kern/renderer-three';

export const STRESS_COUNTS = [100, 1_000, 10_000] as const;
const state = { count: 1_000, seed: 1 };

export function setStressCount(count: number): void {
  state.count = count;
}

export const stressScene: SceneDefinition = {
  id: 'stress',
  label: 'Entity-Stresstest',
  async create(ctx) {
    return new StressScene(ctx);
  },
};

function halfExtentFor(count: number): number {
  return Math.max(10, Math.round(Math.sqrt(count) * 1.2));
}

class StressScene implements DemoScene {
  readonly engine: EngineBridge;
  private readonly ctx: SceneContext;
  private batches: InstanceBatches;
  private counts = document.createElement('span');
  private readonly half: number;

  constructor(ctx: SceneContext) {
    this.ctx = ctx;
    this.half = halfExtentFor(state.count);
    this.engine = new EngineBridge(ctx.runtime, this.half, ctx.tickRate);
    ctx.viewport.setGround(this.half);
    ctx.viewport.frame(this.half);
    ctx.viewport.root.add(arenaBorder(this.half));
    ctx.settings.append(
      section(
        'Stresstest',
        row('Nah / Fern / Aus', this.counts),
        row(
          'Entities',
          selectInput(
            STRESS_COUNTS.map((c) => [String(c), c.toLocaleString('de-DE')]),
            String(state.count),
            (v) => {
              state.count = Number(v);
              ctx.rebuild();
            },
          ),
        ),
        row(
          'Seed',
          numberInput(state.seed, (v) => ((state.seed = v | 0), this.reset())),
        ),
      ),
    );
    this.batches = new InstanceBatches(
      state.count,
      new RoundedBoxGeometry(1, 1, 1, 1, 0.08),
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    );
    ctx.viewport.root.add(...this.batches.meshes);
    this.reset();
  }

  reset(): void {
    this.engine.raw.reset();
    this.engine.raw.spawn_swarm(state.count, state.seed, this.half);
  }

  transfer(): Snapshot {
    return this.engine.syncMatrices();
  }

  apply(s: Snapshot): void {
    const { lod, cull } = this.ctx.atmosphere.cfg;
    const v = this.batches.update(s, this.ctx.viewport.camera, lod * this.ctx.viewport.profile.detail, cull, Math.sqrt(3) / 2);
    const text = [v.nearCount, v.farCount, s.count - v.nearCount - v.farCount].join(' / ');
    if (this.counts.textContent !== text) this.counts.textContent = text;
  }

  pick(x: number, y: number): number {
    return this.batches.pick(this.ctx.viewport.pick(x, y, this.batches.meshes));
  }

  dispose(): void {
    this.engine.dispose();
  }
}
