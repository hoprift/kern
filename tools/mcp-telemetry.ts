import { createEmitter } from './emitter.mjs';
import { capabilities } from '../packages/engine-runtime/src/blueprint.ts';

const ops = createEmitter('Kern');
export const flushTelemetry = ops.flush;
type Fields = Record<string, unknown>;
function fields(value: unknown): Fields {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
}

// Only constants from the engine schema or the lists below become event names.
function requested(tool: string, args: Fields, result: Fields) {
  const labels = new Set<string>();
  const select = (value: unknown, allowed: readonly string[]) => {
    for (const key of allowed) if (value === key) labels.add(key);
  };
  if (tool === 'game_blueprint' || tool === 'game_generate') {
    const plan = fields(args.plan ?? result.blueprint ?? result.plan);
    select(plan.mode, ['race', 'onFoot']);
    for (const key of ['gates', 'hazards', 'enemies', 'pickups', 'guards']) {
      const count = plan[key];
      if (typeof count === 'number' && count > 0) labels.add(key);
    }
    for (const key of ['door', 'defeatAll', 'progression', 'night']) if (plan[key] === true) labels.add(key);
    const features = { See: 'lake', Straße: 'road', Fußweg: 'path', Hügel: 'hill', Bank: 'bench', Baum: 'tree' };
    for (const [key, label] of Object.entries(features)) {
      if (Array.isArray(plan.features) && plan.features.includes(key)) labels.add(label);
    }
    for (const goal of Object.keys(capabilities.goals)) {
      if (Array.isArray(plan.objectives) && plan.objectives.includes(goal)) labels.add(goal);
    }
    const profile = fields(plan.experience);
    select(profile.view, capabilities.engine.cameras);
    select(profile.movement, ['standard', 'agile', 'heavy', 'parkour']);
    for (const key of ['music', 'map']) if (profile[key] === true) labels.add(key);
  } else if (tool === 'game_definition') {
    const game = fields(args.definition);
    select(args.example, ['sprint', 'vault', 'parkour', 'sentinels']);
    select(fields(game.player).controller, capabilities.engine.controllers);
    select(fields(game.player).camera, capabilities.engine.cameras);
    for (const key of ['squad', 'story', 'presentation', 'kit', 'combat']) if (game[key]) labels.add(key);
    if (Array.isArray(game.objects)) {
      for (const obj of game.objects) select(fields(obj).kind, capabilities.engine.objects);
    }
  } else if (tool === 'forma_mission') {
    select(args.mode, ['run', 'infiltration']);
    if (args.barrier) labels.add('barrier');
    if (Array.isArray(args.guards) && args.guards.length) labels.add('guards');
  }
  return labels;
}

// The caller supplies the name from TOOLS, never the untrusted RPC name.
export function beginCall(tool: string, metadata: unknown) {
  if (!ops.enabled) return;
  const parent = fields(metadata).traceparent;
  const context = {
    gameId: process.env.OPS_GAME_ID, playerId: process.env.OPS_PLAYER_ID, sessionId: process.env.OPS_SESSION_ID,
    traceparent: typeof parent === 'string' ? parent : process.env.OPS_TRACEPARENT,
  };
  const span = ops.start('mcp.' + tool, context);
  return (args?: Fields, result?: Fields, error?: unknown) => {
    span.end(result?.ok ? {} : { error: error ?? true });
    if (!args || !result) return;
    for (const label of requested(tool, args, result)) {
      ops.log('requested.' + label, { ...context, traceparent: span.traceparent });
    }
  };
}
