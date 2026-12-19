import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('MCP closes with correlated, allowlisted tool and feature events only', () => {
  const traceId = 'a'.repeat(32);
  const parentSpanId = 'b'.repeat(16);
  const _meta = { traceparent: `00-${traceId}-${parentSpanId}-01` };
  const requests = [
    { name: 'game_blueprint', _meta, arguments: { check: true, plan: {
      version: 1, title: 'private-title', world: 'Meadow', difficulty: 'easy', seconds: 60,
      features: ['Straße'], objectives: ['collect', 'collect'], guards: 0, duration: 0, night: false,
    } } },
    { name: 'private-tool' },
    { name: 'camera_apply', arguments: { label: 'private-label' } },
    { name: 'game_blueprint', arguments: { prompt: 'private-prompt', check: true, save: true } },
  ];
  const input = requests.map((params, id) => JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', params, id })).join('\n');
  const child = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    globalThis.fetch = async (_, options) => {
      process.stderr.write(options.body + '\\n');
      return { ok: true };
    };
    (await import('./engine-mcp.ts')).serve();
  `], {
    cwd: import.meta.dirname, input, encoding: 'utf8',
    env: { OPS_INGEST_URL: 'https://ops.invalid/api/ops/ingest', OPS_INGEST_TOKEN: 'private-token',
      OPS_GAME_ID: 'game', OPS_PLAYER_ID: 'player', OPS_SESSION_ID: 'session' },
  });
  assert.equal(child.status, 0, child.stderr);
  const replies = child.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(replies.map(r => r.id), [0, 1, 2, 3]);
  assert.equal(replies[0].result.isError, false);
  assert.doesNotMatch(child.stderr, /private-/);
  const logs = child.stderr.trim().split('\n').flatMap(line => JSON.parse(line).logs);
  assert.deepEqual(logs.map(l => l.message), ['mcp.game_blueprint', 'requested.road', 'requested.collect',
    'mcp.unknown', 'mcp.camera_apply', 'mcp.game_blueprint']);
  assert.ok(logs.every(l => l.service === 'Kern' && l.gameId === 'game' && l.playerId === 'player' && l.sessionId === 'session'));
  assert.equal(logs[0].parentSpanId, parentSpanId);
  assert.equal(logs[0].traceId, traceId);
  assert.ok(logs[0].durationMs >= 0);
  assert.ok(logs.slice(1, 3).every(l => l.traceId === traceId && l.parentSpanId === logs[0].spanId));
  assert.ok(logs.slice(3).every(l => l.level === 'error'));
});
