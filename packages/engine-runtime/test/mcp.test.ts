// M14: the engine MCP server as a real child process over stdio, spoken to
// like an MCP client: initialize → initialized → tools/list → tools/call.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CONTENT = '.engine/mcp-test-content';
const contentPath = `${ROOT}${CONTENT}`;

let child: ReturnType<typeof spawn>;
const pending = new Map<number, (m: Record<string, unknown>) => void>();
let nextId = 1;
const stdoutLines: string[] = [];

function send(method: string, params?: object, notify = false): Promise<Record<string, unknown>> {
  const id = notify ? undefined : nextId++;
  child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', ...(id !== undefined ? { id } : {}), method, ...(params ? { params } : {}) })}\n`);
  return notify ? Promise.resolve({}) : new Promise((r) => pending.set(id!, r));
}

async function call(name: string, args: object = {}) {
  const res = (await send('tools/call', { name, arguments: args })) as { result?: { structuredContent: Record<string, unknown>; isError: boolean; content: { text: string }[] }; error?: { code: number; data?: { code: string } } };
  return res;
}

before(() => {
  rmSync(contentPath, { recursive: true, force: true });
  child = spawn(process.execPath, [`${ROOT}tools/engine-mcp.ts`], { cwd: ROOT, env: { ...process.env, ENGINE_CONTENT_DIR: CONTENT }, stdio: ['pipe', 'pipe', 'pipe'] });
  createInterface({ input: child.stdout! }).on('line', (line) => {
    stdoutLines.push(line);
    const m = JSON.parse(line);
    pending.get(m.id)?.(m);
    pending.delete(m.id);
  });
});

after(() => {
  child.stdin!.end();
  child.kill();
  rmSync(contentPath, { recursive: true, force: true });
});

test('handshake, tool list, schemas and annotations', async () => {
  const init = (await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })) as { result: { protocolVersion: string; serverInfo: { name: string; title: string; version: string }; capabilities: { tools: object } } };
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'gameengine');
  assert.equal(init.result.serverInfo.title, 'Kern');
  assert.ok(init.result.capabilities.tools);
  await send('notifications/initialized', undefined, true);
  const old = (await send('initialize', { protocolVersion: '1999-01-01' })) as { result: { protocolVersion: string } };
  assert.equal(old.result.protocolVersion, '2025-06-18', 'unknown version → latest supported');
  const list = (await send('tools/list')) as { result: { tools: { name: string; inputSchema: { type: string }; annotations: { readOnlyHint: boolean } }[] } };
  const names = list.result.tools.map((t) => t.name).sort();
  const expected = ['animation_apply', 'animation_outline', 'animations_similar', 'benchmark_run', 'camera_apply', 'camera_outline', 'controller_create', 'controller_outline', 'controller_update', 'engine_dependencies', 'engine_diff', 'engine_modules', 'engine_outline', 'engine_status', 'explore_check', 'forma_mission', 'game_assemble', 'game_blueprint', 'game_capabilities', 'game_definition', 'game_generate', 'game_preview', 'game_validate', 'kern_status', 'kern_update', 'region_simulate', 'replay_compare', 'replay_run', 'shared_bench', 'shared_check', 'shared_presets'];
  assert.deepEqual(names, expected);
  assert.ok(list.result.tools.every((t) => t.inputSchema.type === 'object'));
  assert.equal(list.result.tools.find((t) => t.name === 'controller_update')!.annotations.readOnlyHint, false);
  assert.equal(((await send('ping')) as { result: object }).result && true, true);
});

test('game_validate runs pinned Forma checks through stdio',async()=>{
  const response=await call('game_validate',{max:50,detail:true});
  assert.equal(response.result?.structuredContent.ok,true,JSON.stringify(response.error));
  const {items}=response.result.structuredContent.checks as {items:{id:string,detail?:{profile:number}}[]};
  for(const name of ['kern-momiji','kern-frostwerk','kern-valley']){
    assert.equal(items.find(r=>r.id==='forma.'+name+'.package')?.detail?.profile,1);
    assert.ok(items.some(r=>r.id==='forma.'+name+'.replay.120'));
  }
});

test('protocol errors: unknown method/tool, invalid arguments, parse error', async () => {
  const m = (await send('nope/method')) as { error: { code: number } };
  assert.equal(m.error.code, -32601);
  const t = await call('rm_rf', {});
  assert.equal(t.error!.code, -32602);
  const bad = await call('engine_outline', { max: -1, foo: 1 });
  assert.equal(bad.error!.code, -32602);
  assert.equal(bad.error!.data!.code, 'INPUT_INVALID');
  const parse = new Promise<Record<string, unknown>>((r) => {
    const n = stdoutLines.length;
    const timer = setInterval(() => {
      if (stdoutLines.length > n) {
        clearInterval(timer);
        r(JSON.parse(stdoutLines[n]));
      }
    }, 5);
  });
  child.stdin!.write('{not json\n');
  assert.equal(((await parse) as { error: { code: number } }).error.code, -32700);
});

test('read tools return compact JSON with versions', async () => {
  const out = await call('engine_dependencies', { max: 0 });
  const renderer = await call('engine_dependencies', { module: 'renderer-three:viewport' });
  const modules = renderer.result!.structuredContent.modules as { items: { uses: string[] }[] };
  assert.ok(modules.items[0].uses.includes('renderer-three:resources'));
  const r = out.result!.structuredContent;
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.deepEqual(r.cycles, []);
  assert.equal(r.serverVersion, '0.4.0');
  assert.equal(out.result!.content[0].text, JSON.stringify(r));
  const sim = (await call('animations_similar', { clip: 'Walk', max: 1 })).result!.structuredContent as { similar: { items: { clip: string }[]; more: number } };
  assert.equal(sim.similar.items[0].clip, 'Run');
  assert.ok(sim.similar.more > 0);
  const prev = (await call('game_preview', { scene: 'sandbox:head-on', frames: 2, size: 64 })).result!.structuredContent;
  assert.equal(prev.ok, true);
  assert.match(String(prev.file), /^\.engine\/previews\/.*\.png$/);
  assert.ok(!JSON.stringify(prev).includes('base64'));
  const cmp = (await call('replay_compare', { a: { script: 'slalom' }, b: { script: 'slalom' } })).result!.structuredContent;
  assert.equal(cmp.identical, true);
  const diff = (await call('replay_compare', { a: { script: 'slalom' }, b: { script: 'brake' } })).result!.structuredContent;
  assert.equal(diff.identical, false);
  assert.equal(typeof diff.firstDivergentTick, 'number');
  const delta=diff.divergence as {entities:{items:{id:number;changes:{component:string}[]}[]}};
  assert.equal(delta.entities.items[0].id,1);
  assert.ok(delta.entities.items[0].changes.some(c=>c.component==='linearVelocity'));
  const outside = await call('replay_run', { file: '../racing/x.rply' });
  assert.equal(outside.result!.isError, true);
  assert.equal(outside.result!.structuredContent.code, 'PATH_OUTSIDE_PROJECT');
});

test('controller: create, dry run, revision check, update', async () => {
  const dry = (await call('controller_create', { id: 'test.hero', config: { run_speed: 9 }, dryRun: true })).result!.structuredContent;
  assert.equal(dry.ok, true);
  assert.equal(dry.written, false);
  assert.ok(!existsSync(`${contentPath}/controllers/test.hero.json`));
  const made = (await call('controller_create', { id: 'test.hero', config: { run_speed: 9 } })).result!.structuredContent as { revision: number; smoke: { runSpeed: number } };
  assert.equal(made.revision, 1);
  assert.ok(Math.abs(made.smoke.runSpeed - 9) < 0.05, `run ${made.smoke.runSpeed}`);
  assert.equal((await call('controller_create', { id: 'test.hero' })).result!.structuredContent.code, 'ALREADY_EXISTS');
  assert.equal((await call('controller_update', { id: 'test.hero', changes: { jump_speed: 8 } })).result!.structuredContent.code, 'REVISION_REQUIRED');
  assert.equal((await call('controller_update', { id: 'test.hero', changes: { jump_speed: 8 }, expectedRevision: 5 })).result!.structuredContent.code, 'REVISION_CONFLICT');
  assert.equal((await call('controller_update', { id: 'test.hero', changes: { warp: 1 }, expectedRevision: 1 })).result!.structuredContent.code, 'CONTROLLER_PARAM_UNKNOWN');
  assert.equal((await call('controller_update', { id: 'test.hero', changes: { radius: -1 }, expectedRevision: 1 })).result!.structuredContent.code, 'CONTROLLER_INVALID');
  const up = (await call('controller_update', { id: 'test.hero', changes: { jump_speed: 8 }, expectedRevision: 1 })).result!.structuredContent as { revision: number; changes: { items: { path: string }[] }; smoke: { jumpHeight: number } };
  assert.equal(up.revision, 2);
  assert.deepEqual(up.changes.items.map((c) => c.path), ['config.jump_speed']);
  assert.ok(up.smoke.jumpHeight > 1.4, `jump ${up.smoke.jumpHeight}`);
  const outline = (await call('controller_outline', {})).result!.structuredContent as { controllers: { items: { id: string; revision: number }[] } };
  assert.deepEqual(outline.controllers.items.map((c) => [c.id, c.revision]), [['test.hero', 2]]);
  assert.equal((await call('controller_create', { id: '../../evil' })).error!.code, -32602);
});

test('camera and animation apply with validation', async () => {
  assert.equal((await call('camera_apply', { id: 'third-person', base: 'third-person' })).result!.structuredContent.code, 'CAMERA_ID_RESERVED');
  assert.equal((await call('camera_apply', { id: 'test.cam', base: 'vehicle.chase', params: { shoulder: 1 } })).result!.structuredContent.code, 'CAMERA_PARAM_UNKNOWN');
  const cam = (await call('camera_apply', { id: 'test.cam', base: 'vehicle.chase', params: { distance: 10 }, fov: { boost: 20, speed: 40 } })).result!.structuredContent as { ok: boolean; revision: number; smoke: { finite: boolean } };
  assert.ok(cam.ok && cam.revision === 1 && cam.smoke.finite);
  const camOutline = (await call('camera_outline', { id: 'test.cam' })).result!.structuredContent as { preset: { params: { distance: number }; fov: { boost: number } } };
  assert.equal(camOutline.preset.params.distance, 10);
  assert.equal(camOutline.preset.fov.boost, 20);

  assert.equal((await call('animation_apply', { id: 'test.anim', states: { walk: { clip: 'Nope' } } })).result!.structuredContent.code, 'ANIM_CLIP_MISSING');
  assert.equal((await call('animation_apply', { id: 'test.anim', transitions: [{ from: 'idle', to: 'jump', duration: 0.1 }] })).result!.structuredContent.code, 'ANIM_TRANSITION_UNKNOWN');
  const anim = (await call('animation_apply', { id: 'test.anim', states: { walk: { speedRef: 1.8 } }, transitions: [{ from: 'fall', to: 'land', duration: 0.1 }] })).result!.structuredContent as { ok: boolean; smoke: { statesVisited: string[]; weightError: number } };
  assert.ok(anim.ok);
  assert.ok(anim.smoke.statesVisited.includes('run') && anim.smoke.weightError < 1e-9);
  const ao = (await call('animation_outline', { preset: 'test.anim', detail: true, max: 2 })).result!.structuredContent as { states: { items: { id: string; speed?: { ref: number } }[] } };
  assert.equal(ao.states.items.find((s) => s.id === 'walk')!.speed!.ref, 1.8);
});

test('Valley: enter, block moving exit, brake, leave, walk and patrol deterministically', async () => {
  const a = (await call('explore_check')).result!.structuredContent;
  assert.equal(a.ok,true,JSON.stringify(a));
  assert.equal(a.hash,(await call('explore_check')).result!.structuredContent.hash);
});

test('shared tools: profile catalog, bot and reproducible visibility hits',async()=>{
  for (const name of ['shared_presets','shared_check','shared_bench']){
    const result=(await call(name)).result!.structuredContent;
    assert.equal(result.ok,true);
    if(name==='shared_bench'){
      assert.equal(result.hits,256);
      assert.equal(result.checksum,468151632511);
      const stats=result.visibility as {near:number;far:number;culled:number};
      assert.equal(stats.near+stats.far+stats.culled,10000);
      assert.ok(stats.culled>0 && stats.near>0 && stats.far>0);
    }
    if(name==='shared_presets')assert.deepEqual(result.weather,['clear','rain','mist']);
  }
});

test('game definitions validate, save with revision protection and round-trip',async()=>{
  const tool=async(args:object)=>(await call('game_definition',args)).result!.structuredContent;
  const id='test.vault';
  const create=async(args:object)=>(await call('game_generate',args)).result!.structuredContent;
  const built=await create({prompt:'Sammle drei Kristalle und öffne die Tür',id,expectedRevision:0,dryRun:true})
  assert.equal(built.ok,true)
  assert.equal(built.written,false)
  assert.equal((await create({plan:built.plan})).ok,true)
  assert.equal((await create({prompt:'Sammle 3 Sterne in 1 Sekunde',id,expectedRevision:0})).code,'PLAYTEST_FAILED')
  const check=await tool({example:'vault'});
  assert.equal(check.ok,true);
  assert.equal((await tool({id,definition:check.definition,expectedRevision:0,dryRun:true})).written,false);
  assert.equal((await tool({id,definition:check.definition,expectedRevision:0})).revision,1);
  assert.equal((await tool({id,example:'sprint',expectedRevision:0})).code,'REVISION_CONFLICT');
  assert.equal((await tool({id})).initialHash,check.initialHash);
  assert.equal((await tool({definition:{version:2}})).code,'GAME_INVALID');
});

test('agents can assemble and revise rules, simulate and resume regions over stdio',async()=>{
  type Assembly={ok:boolean;written:boolean;rules:import('../src/authoring.ts').RuleNode[];definition:unknown;runs:unknown[]}
  const assemble=async(args:object)=>(await call('game_assemble',args)).result!.structuredContent as Assembly
  const first=await assemble({prompt:'Sammle drei Kristalle',ordered:true})
  assert.equal(first.ok,true)
  assert.equal(first.written,false)
  assert.deepEqual(first.rules[1].rule.requires,['item-1'])
  first.rules[0].rule.points=70
  const second=await assemble({definition:first.definition,rules:first.rules,target:1})
  assert.equal(second.ok,true)
  assert.equal(second.rules[0].rule.points,70)
  assert.equal(second.runs.length,3)
  const plan={id:'camp',revision:1,hz:60,climate:{seed:3,dayTicks:3600,seasonDays:3},
    objects:[{id:'gate',position:[0,0,0],components:{door:{locked:true,key:'house'},interaction:{range:2},
      health:{max:5},material:{type:'wood'},network:{replicated:true}}}]}
  type Trial=ReturnType<typeof import('../src/regions.ts').simulateRegion>&{ok:boolean}
  const region=async(args:object)=>(await call('region_simulate',args)).result!.structuredContent as Trial
  const start=await region({plan,until:1,actions:[{tick:0,id:'gate',verb:'use',keys:['house'],from:[1,0,0]}]})
  assert.equal(start.ok,true)
  assert.equal(start.replicas.gate.attributes?.open,1)
  const end=await region({plan,save:start.save,until:3,actions:[{tick:2,id:'gate',verb:'damage',amount:6}]})
  assert.equal(end.events[0].reaction?.vfx.kind,'chips')
  assert.equal(end.save.objects.gate.health,0)
  assert.equal((await region({plan,save:end.save,until:2})).ok,false)
})

test('blueprint schema and dry run over stdio',async()=>{
  const catalog=(await call('game_capabilities',{})).result!.structuredContent
  assert.ok(catalog.schema)
  const spec=(await call('game_blueprint',{prompt:'Sammle, rette und verteidige das Lager nachts',check:true})).result!.structuredContent
  assert.equal(spec.ok,true)
  assert.equal(spec.file,undefined)
  assert.equal((await call('game_blueprint',{plan:spec.blueprint,check:true})).result!.structuredContent.ok,true)
})
