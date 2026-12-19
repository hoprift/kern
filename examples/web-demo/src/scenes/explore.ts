import * as T from 'three';
import { EngineBridge, type Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { cameraRelativeInput, CHARACTER_ACTION } from '../../../../packages/engine-runtime/src/character.ts';
import { LOCOMOTION } from '../../../../packages/engine-runtime/src/animation/presets.ts';
import { formaTrackLayout } from '../../../../packages/engine-runtime/src/forma/track.ts';
import { MATERIAL_SETUP, RACING_SETUP } from '../../../../packages/engine-runtime/src/track.ts';
import { GroundQueries } from '../../../../packages/engine-runtime/src/forma/ground.ts';
import { worldKey } from '../../../../packages/engine-runtime/src/forma/profile.ts';
import { setupValley, VALLEY } from '../../../../packages/engine-runtime/src/replay.ts';
import { GraphPlayer, loadAnimatedModel, applyTwoBoneIK } from '../anim-three.ts';
import { byId, row, section, el } from '../ui.ts';
import { MANNEQUIN_URL } from './animation.ts';
import { loadMap } from './forma.ts';
import { CarModel } from './racing.ts';
import type { SceneDefinition } from './types.ts';

export const exploreScene: SceneDefinition = {
  id: 'explore',
  label: 'Valley · Erkundung',
  preferredCamera: 'third-person',
  async create(ctx) {
    const models = await Promise.all([0, 1].map(() => loadAnimatedModel(MANNEQUIN_URL, LOCOMOTION.rig)));
    ctx.signal.throwIfAborted();
    const { loaded, map } = await loadMap(ctx, ctx.playback?.world === VALLEY ? 'valley' : 'kern-valley');
    const { world, conversion } = loaded;
    if (ctx.playback && ctx.playback.world !== worldKey(map)) {
      world.dispose();
      throw Error('Valley-Revision der Aufnahme fehlt');
    }
    if (ctx.signal.aborted) {
      world.dispose();
      ctx.signal.throwIfAborted();
    }
    const layout = formaTrackLayout(conversion, world.markers, 'spawn', loaded.profile?.terrain ?? world.terrain, undefined, loaded.profile);
    const version = ctx.playback ? ctx.playback.setup ?? RACING_SETUP : loaded.profile ? MATERIAL_SETUP : RACING_SETUP;
    const engine = new EngineBridge(ctx.runtime, layout.halfExtent, ctx.tickRate);
    const raw = engine.raw;
    let setup;
    const carBox=ctx.playback ? ctx.playback.carBox : true;
    try { setup = setupValley(engine,layout,version,carBox); }
    catch (error) { engine.dispose(); world.dispose(); throw error; }
    const {vehicleId:vehicle, ids} = setup;
    const ground = loaded.profile && version === MATERIAL_SETUP ? new GroundQueries(loaded.profile, () => raw) : undefined;
    const car = new CarModel();
    const players = models.map((m) => new GraphPlayer(m, LOCOMOTION.graph));
    const [hero, npc] = models.map((m) => m.root);
    const { viewport: v } = ctx;
    v.frame(85);
    const env = ctx.atmosphere;
    v.root.add(hero, npc, car.root);
    const hud = byId('hud');
    hud.hidden = false;
    hud.textContent = 'Valley · Erkundung';
    let riding = false;
    let time = 0;
    let pendingUse = false,
      previousUse = false;
    const state = new Float32Array(9);
    const dir = new T.Vector3();
    const hand = new T.Vector3(),
      pole = new T.Vector3();
    ctx.settings.append(
      section(
        'Valley · Erkundung',
        el('p', {
          textContent:
            'Zum Einsteigen ans Auto gehen. Zum Aussteigen anhalten. Die Tasten lassen sich in den Einstellungen ändern.',
        }),
        row('Fahrprofil', el('span', { textContent: 'Touring' })),
      ),
    );
    // Separate the two mannequins visually without mutating the shared GLB.
    const npcMaterial = (models[1].skinned.material as T.MeshStandardMaterial).clone();
    npcMaterial.color.setHex(0xffaf68);
    models[1].skinned.material = npcMaterial;
    const target = () => (riding ? car.target : hero);
    for (const control of ctx.settings.querySelectorAll('input')) {
      control.addEventListener('change', () => control.blur());
    }
    function apply(snapshot: Snapshot) {
      const { ids: keys, data, stride, count } = snapshot;
      for (let i = 0; i < count; i++) {
        const root = keys[i] === vehicle ? car.root : keys[i] === ids[0] ? hero : npc;
        root.position.fromArray(data, i * stride);
        root.quaternion.fromArray(data, i * stride + 3);
      }
    }
    apply(engine.syncTransforms());
    v.camera.position.copy(hero.position).add(new T.Vector3(2, 3, 4));
    v.camera.lookAt(hero.position.x, hero.position.y + 1.25, hero.position.z);
    return {
      engine,
      source:{layout,revision:worldKey(map)},
      replayMeta: () => ({format:'engine-replay', version:1, scene:'explore', world:worldKey(map),
        setup:version, carBox, tickRate:raw.tick_rate}),
      apply,
      cameraTarget: target,
      clearTrails() { v.rig.resetChase(); env.sound?.resetVehicle(); },
      hudMode: () => (riding ? 'Fahrt' : 'Zu Fuß'),
      reset: ctx.rebuild,
      pick(x, y) {
        for (const [i, root] of [hero, npc, car.root].entries()) {
          if (root.visible && v.pick(x, y, [root])) return [ids[0], ids[1], vehicle][i];
        }
        return 0;
      },
      input(s) {
        const pressed = Boolean(s.keys?.use);
        if (pressed && !previousUse) pendingUse = true;
        previousUse = pressed;
        const use = pendingUse ? 16 : 0;
        if (riding) return { ...s, actions: s.actions | use };
        v.camera.getWorldDirection(dir);
        const [x, y] = cameraRelativeInput(s.x, s.y, Math.atan2(dir.x, dir.z));
        const k = s.keys;
        return {
          x,
          y,
          actions:
            use |
            (k?.space ? CHARACTER_ACTION.jump : 0) |
            (k?.shift ? CHARACTER_ACTION.run : 0) |
            (k?.crouch ? CHARACTER_ACTION.crouch : 0),
        };
      },
      transfer: () => engine.syncTransforms(),
      frame() {
        const now = raw.sim_time,
          dt = Math.min(0.25, now - time);
        time = now;
        if (dt > 0) pendingUse = false;
        raw.explore_state(state);
        if (riding !== Boolean(state[8])) {
          riding = Boolean(state[8]);
          hero.visible = !riding;
          const mode = riding ? 'vehicle.chase' : 'third-person';
          v.setCameraMode(mode, target());
          byId<HTMLSelectElement>('camera-select').value = mode;
          env.sound?.play('door', car.root.position);
        }
        for (let i = 0; i < 2; i++) {
          if (i === 0 && riding) continue;
          const o = i * 4,
            flags = state[o + 3],
            speed = state[o];
          const events = players[i].graph.update(dt, {
            speed,
            vy: state[o + 1],
            airTime: state[o + 2],
            grounded: flags & 1,
            crouching: (flags >> 1) & 1,
            jumped: (flags >> 2) & 1,
          });
          players[i].apply(speed);
          if (i === 1 && events.some((e) => e.name === 'footstep')) env.sound?.play('step', models[i].root.position);
        }
        // Nearby walkers greet the player using a world-space hand target.
        if (!riding && hero.position.distanceTo(npc.position) < 6) {
          const m = models[1];
          npc.updateMatrixWorld(true);
          npc.localToWorld(hand.set(-0.46, 1.72 + 0.1 * Math.sin(time * 6), 0.25));
          npc.localToWorld(pole.set(-1, 1.3, 0));
          applyTwoBoneIK(m.bone('upperArm_R'), m.bone('lowerArm_R'), m.bone('hand_R'), hand, pole);
        }
        raw.vehicle_telemetry(vehicle);
        const t = new Float32Array(ctx.runtime.memory.buffer, raw.telemetry_ptr(), 9);
        const speed = t[0],
          drift = t[6] > 0.5;
        car.update(t[1], t[3], dt);
        car.follow(t[1],t[2],t[5],raw.sim_time);
        const p = car.root.position;
        const pos = target().position;
        env.surface = ground?.feedback(pos.x, pos.y - (riding ? 0.5 : 0), pos.z);
        if (riding) env.vehicle(car.root, speed, t[1], drift, raw.contacts > 0);
        else env.walker(hero.position, state[0], Boolean(state[3] & 1));
        const distance = hero.position.distanceTo(p);
        const use = env.cfg.keys.use.replace('Key', '');
        const label = riding
          ? Math.round(speed * 3.6) + ' km/h · ' + (speed < 0.5 ? use + '  Aussteigen' : 'Zum Aussteigen anhalten')
          : distance < 3.2
            ? use + '  Einsteigen'
            : 'Auto · ' + Math.round(distance) + ' m';
        if (hud.textContent !== label) hud.textContent = label;
        world.update?.(v.camera);
      },
      dispose() {
        hud.hidden = true;
        players.forEach((p) => p.dispose());
        models.forEach((m) => m.skinned.skeleton.dispose());
        world.dispose();
        engine.dispose();
      },
    };
  },
};
