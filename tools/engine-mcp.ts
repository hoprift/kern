import {blueprintSchema} from '../packages/engine-runtime/src/blueprint.ts'
// Engine MCP server (M14): Model Context Protocol over stdio (JSON-RPC 2.0,
// one message per line), protocol 2025-06-18 (also accepts 2025-03-26 and
// 2024-11-05). Dependency-free; exposes the engine operations 1:1.
//
//   node tools/engine-mcp.ts
//
// kern_update is opt-in and limited to the two trusted sibling games.
// Other tools: no free file access. File inputs must lie inside the
// engine project; writes go only to the content directory (`content/`,
// revision-checked, with dryRun) or the tool cache `.engine/`. stdout
// carries protocol messages only; all logging goes to stderr.
import { kernStatus, kernUpdate } from './kern-mcp.ts';
import {sharedBench} from './shared-bench.ts';
import { exploreCheck } from './explore-check.ts';
import { createInterface } from 'node:readline';
import { OPS as BASE_OPS, OPS_VERSION } from './engine-ops.ts';
import { EXT_OPS, ID_RE, insideRoot } from './engine-ops-ext.ts';

// Anything printed by libraries must not corrupt the protocol stream.
console.log = console.info = console.warn = console.debug = (...a: unknown[]) => process.stderr.write(`${a.map(String).join(' ')}\n`);

export const SERVER_INFO = { name: 'gameengine', title: 'Kern', version: '0.4.0' };
export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_RESULT_CHARS = 100_000;

type Schema = {
  type?: string;
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  enum?: readonly unknown[];
  minimum?: number;
  maximum?: number;
  pattern?: string;
  maxLength?: number;
  items?: Schema;
  maxItems?: number;
};

const str = (description: string, extra: Schema = {}): Schema => ({ type: 'string', description, maxLength: 200, ...extra });
const int = (description: string, minimum: number, maximum: number): Schema => ({ type: 'integer', description, minimum, maximum });
const bool = (description: string): Schema => ({ type: 'boolean', description });
const num = (description: string): Schema => ({ type: 'number', description });
const common = { max: int('Obergrenze für Listen (Rest in `more`)', 0, 500), detail: bool('Details pro Eintrag') };
const id = str('Stabile id (a-z, 0-9, . und -)', { pattern: ID_RE.source, maxLength: 64 });
const writeArgs = { expectedRevision: int('Aktuelle Revision aus dem Outline-Tool (Pflicht bei bestehenden Einträgen)', 0, 1_000_000), dryRun: bool('Nur prüfen und Änderungen zeigen, nichts schreiben') };
const replaySource: Schema = { type: 'object', additionalProperties: false, properties: { file: str('.rply-Datei innerhalb des Engine-Projekts'), script: str('Fahrskript-id (wird frisch aufgezeichnet)') } };
const numberMap: Schema = { type: 'object', additionalProperties: { type: 'number' } };
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: 'object', additionalProperties: false, properties, required });

interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Schema;
  readOnly: boolean;
  run: (args: Record<string, unknown>) => Promise<{ ok: boolean }>;
}

type AnyOp = (a: object) => Promise<{ ok: boolean }>;
const op = (name: keyof typeof BASE_OPS | keyof typeof EXT_OPS): AnyOp => ((BASE_OPS as Record<string, AnyOp>)[name] ?? (EXT_OPS as Record<string, AnyOp>)[name]);

const planFields={
  title:str('Spielname',{maxLength:80}),mode:{type:'string',enum:['race','onFoot']},
  seconds:int('Zeitlimit',1,3600),resource:str('Name der Sammelobjekte',{maxLength:24}),
  pickups:int('Sammelobjekte',0,10),enemies:int('Gegner',0,12),defeatAll:bool('Alle Gegner besiegen'),
  hazards:int('Glutfelder',0,6),gates:int('Tore inklusive Ziel, nur Rennen',0,8),door:bool('Schalter und Tür'),
  difficulty:{type:'string',enum:['easy','normal','hard']}
} satisfies Record<string,Schema>
export const TOOLS: ToolDef[] = [
  {name:'game_capabilities',title:'Kern-Fähigkeiten',readOnly:true,description:'Spielplanschema, Regeln, Werkzeuge und Grenzen',inputSchema:obj({}),run:op('game_capabilities')},
  {name:'game_blueprint',title:'Spielplan prüfen und spielen',readOnly:false,
    description:'Genau einen Plan oder eine Spielidee angeben. Ohne check erfolgt ein Forma-Export mit sechs Spieltests und Replays.',
    inputSchema:obj({plan:blueprintSchema,prompt:str('Spielidee',{maxLength:1000}),check:bool('Nur Regeln prüfen'),save:bool('Getestetes Paket lokal speichern')}),
    run:op('game_blueprint')},
  {name:'forma_mission',title:'Forma-Welt mit Ziellauf oder Infiltration',readOnly:false,
    description:'Forma erzeugt Welt, Props, Wege und Zielmarker. Kern prüft Boden, Wegvarianten, Sieg und Replay. Optional als lokales Playground-Paket speichern.',
    inputSchema:obj({base:str('Optionaler Dateiname aus .engine/forma-games für einen Folgeprompt'),prompt:str('Weltidee, Spielidee im Modus prompt oder Folgeprompt bei base',{maxLength:1000}),mode:str('Missionsmodus',{enum:['run','infiltration','prompt']}),
      barrier:str('ID des Forma-Props als Schranke'),guards:{type:'array',maxItems:12,items:obj({spawn:str('Zielmarker'),patrol:str('Patrouillenziel')},['spawn'])},
      seconds:int('Zeitlimit',1,3600),save:bool('Lokal in .engine speichern')},['prompt']),
    run:op('forma_mission')},
  {name:'game_assemble',title:'Spielregeln zusammensetzen und prüfen',readOnly:true,
    description:'Genau eine Quelle aus prompt, plan oder Arena-definition. Optional vollständige rules aus einem früheren Lauf bearbeiten und target als gewünschte Siegquote setzen. Gibt Definition und Replay-Prüfungen zurück. Speichern separat mit game_definition.',
    inputSchema:obj({prompt:str('Spielidee',{maxLength:1000}),plan:obj(planFields,Object.keys(planFields)),
      definition:{type:'object',additionalProperties:true},ordered:bool('Ziele der Reihe nach auslösen'),
      rules:{type:'array',items:obj({id:str('Objekt-ID'),rule:{type:'object',additionalProperties:true}},['id','rule'])},
      target:{type:'number',minimum:0,maximum:1}}),run:op('game_assemble')},
  {name:'region_simulate',title:'Region mit Komponenten simulieren',readOnly:true,
    description:'Region planen und testen. plan enthält id, revision, hz, climate mit seed, dayTicks, seasonDays und objects mit id, position [x,y,z] und components. Aktionen in Tickfolge. Liefert Ereignisse, Replikationsdaten und einen fortsetzbaren Spielstand.',
    inputSchema:obj({plan:obj({id:str('Region'),revision:int('Revision',1,1000000),hz:{type:'integer',enum:[30,60,120,240]},
      climate:obj({seed:num('Seed'),dayTicks:num('Ticks pro Tag'),seasonDays:num('Tage pro Jahreszeit')},['seed','dayTicks','seasonDays']),
      objects:{type:'array',maxItems:64,items:obj({id:str('Objekt'),position:{type:'array',items:num('Meter'),maxItems:3},
        components:{type:'object',additionalProperties:true}},['id','position','components'])}},['id','revision','hz','climate','objects']),
      save:{type:'object',additionalProperties:true},until:num('Absoluter Zieltick'),
      actions:{type:'array',maxItems:128,items:obj({tick:num('Tick'),id:str('Objekt'),verb:{type:'string',enum:['use','heat','damage','treat']},
        from:{type:'array',items:num('Meter'),maxItems:3},keys:{type:'array',items:str('Schlüssel')},amount:num('Menge oder Temperatur'),
        kind:{type:'string',enum:['wound','illness','hunger','thirst']}},['tick','id','verb'])}},['plan','until']),run:op('region_simulate')},
  {name:'game_generate',title:'Spiel planen, bauen und testen',readOnly:false,
    description:'Spielidee als prompt oder expliziten plan angeben. Rennen mit Toren oder zu Fuß sammeln, kämpfen, ausweichen und Türen öffnen. Bot und Replay prüfen den Sieg. Nur mit id und expectedRevision speichern.',
    inputSchema:obj({prompt:str('Spielidee',{maxLength:1000}),plan:obj(planFields,Object.keys(planFields)),id,...writeArgs}),
    run:op('game_generate')},
  {name:'game_definition',title:'Spieldefinition prüfen oder speichern',readOnly:false,
    description:'Ohne Argumente Spiele auflisten, mit id lesen. example oder definition allein prüft den Aufbau. Mit zusätzlicher id erstellen oder revisionsgeprüft ändern.',
    inputSchema:obj({id,example:{type:'string',enum:['sprint','vault','parkour','sentinels']},definition:{type:'object',additionalProperties:true},...writeArgs}),
    run:op('game_definition')},
  {name:'kern_status',title:'Kern-Versionen',readOnly:true,description:'Pins beider Spiele, geprüftes SDK und letzte Sicherung anzeigen.',inputSchema:obj({}),run:kernStatus},
  {name:'kern_update',title:'Kern in beiden Spielen aktualisieren',readOnly:false,description:'Geprüftes SDK übernehmen oder letzte Änderung zurücknehmen. Standard ist Vorschau. Schreiben erfordert KERN_ALLOW_GAME_UPDATES=1 und führt lokale Projektskripte aus.',inputSchema:obj({action:{type:'string',enum:['update','rollback']},expectedRevision:str('Revision aus kern_status',{pattern:'^[a-f0-9]{64}$'}),dryRun:bool('Nur Vorschau')},['action','expectedRevision']),run:kernUpdate},
  {name:'shared_bench',title:'Sichtabfragen messen',readOnly:true,description:'30 Durchläufe mit je 256 Strahlen in Valley und Sichtbarkeit von 10.000 Instanzen, Laufzeiten in ms.',inputSchema:obj({}),run:sharedBench},
  {name:'shared_check',title:'Gemeinsame Module prüfen',readOnly:true,description:'Strecken-Bot, Kontakte, Replay und Controller-Eingaben prüfen.',inputSchema:obj({}),run:op('shared_check')},
  {name:'shared_presets',title:'Gemeinsame Vorgaben',readOnly:true,description:'Eingabe-, Ton-, Wetter- und Effektbibliothek anzeigen.',inputSchema:obj({}),run:op('shared_presets')},
  {name:'explore_check', title:'Valley prüfen', readOnly:true, description:'Prüft Patrouille, Einstieg, Fahrt, Ausstiegssperre und Fußweg in Valley r1.',inputSchema:obj({}),run:exploreCheck},
  { name: 'engine_outline', title: 'Engine-Übersicht', readOnly: true, description: 'Module und öffentliche Items mit stabilen IDs (kompakt, max/more).', inputSchema: obj({ module: str('Modul-id, z. B. engine-core'), ...common }), run: op('engine_outline') },
  { name: 'engine_status', title: 'Engine-Status', readOnly: true, description: 'Build-, Paket- und Konfigurationsstatus mit WASM-Smoke-Lauf und Versionen.', inputSchema: obj({ ...common }), run: op('engine_status') },
  { name: 'engine_diff', title: 'Engine-Diff', readOnly: false, description: 'Datei- und API-Änderungen gegen die gespeicherte Baseline (.engine/baseline.json); save=true setzt die Baseline neu.', inputSchema: obj({ save: bool('Baseline nach dem Vergleich speichern'), ...common }), run: op('engine_diff') },
  { name: 'engine_modules', title: 'Engine-Module', readOnly: true, description: 'Module (Rust-Module, Runtime-Pakete) mit Dateien, Zeilen und Exporten.', inputSchema: obj({ ...common }), run: op('engine_modules') },
  { name: 'engine_dependencies', title: 'Abhängigkeiten', readOnly: true, description: 'Modul-Abhängigkeitsgraph, Zyklen (Fehlercode DEPENDENCY_CYCLE), externe Pakete und Import-Hülle je Modul.', inputSchema: obj({ module: str('Modul-id oder Kurzname, z. B. camera'), ...common }), run: op('engine_dependencies') },
  { name: 'game_validate', title: 'Spiel validieren', readOnly: true, description: 'Fahrtests, Replay-Determinismus, Forma-Pakete mit Profilprüfung und 60/120-Hz-Replays. rust=true zusätzlich cargo test (langsam).', inputSchema: obj({ rust: bool('cargo test --workspace ausführen'), ...common }), run: op('game_validate') },
  { name: 'game_preview', title: 'Vorschau (Kontaktbogen)', readOnly: false, description: 'Rendert einen kompakten Draufsicht-Kontaktbogen als PNG nach .engine/previews/ und gibt nur Pfad und Kennzahlen zurück (keine Bilddaten).', inputSchema: obj({ scene: str('sandbox:<szenario> | course | drive:<skript> | forma:<welt>'), frames: int('Kacheln', 1, 8), ticks: int('Simulierte Ticks', 1, 3600), size: int('Kachelgröße px', 64, 256), max: common.max }), run: op('game_preview') },
  { name: 'benchmark_run', title: 'Benchmarks', readOnly: true, description: 'Mikro-Benchmarks (Median/P95/P99 ms pro Tick).', inputSchema: obj({ suite: { type: 'string', enum: ['stress', 'vehicles', 'collision', 'physics', 'characters', 'all'] }, quick: bool('Kurzlauf'), ...common }), run: op('benchmark_run') },
  {
    name: 'replay_run', title: 'Replay prüfen', readOnly: false, description: 'Spielt ein Replay ab und prüft Checkpoints. file (im Projekt) oder script; saveAs speichert ein aufgezeichnetes Skript unter .engine/replays/.',
    inputSchema: obj({ file: str('.rply-Datei innerhalb des Engine-Projekts'), script: str('Fahrskript-id'), saveAs: str('Dateiname (id.rply)', { pattern: '^[a-z0-9][a-z0-9.-]{0,60}\\.rply$' }), ...common }),
    run: async (a) => {
      if (a.file && !insideRoot(String(a.file))) return { ok: false, code: 'PATH_OUTSIDE_PROJECT', error: 'Replay-Dateien nur innerhalb des Engine-Projekts' } as never;
      const save = a.saveAs ? insideRoot(`.engine/replays/${a.saveAs}`) : undefined;
      if (save) (await import('node:fs')).mkdirSync(insideRoot('.engine/replays')!, { recursive: true });
      return op('replay_run')({ file: a.file ? insideRoot(String(a.file)) : undefined, script: a.script, save, max: a.max, detail: a.detail });
    },
  },
  { name: 'replay_compare', title: 'Replays vergleichen', readOnly: true, description: 'Spielt zwei Replays im Gleichschritt und meldet den ersten Unterschied mit Entity-IDs, Komponenten und Soll-/Istwerten. a ist die Referenz. max begrenzt Entities und Metadaten.', inputSchema: obj({ a: replaySource, b: replaySource, ...common }, ['a', 'b']), run: op('replay_compare') },
  { name: 'controller_outline', title: 'Controller-Übersicht', readOnly: true, description: 'Character-Controller-Parameter, Aktionen und gespeicherte Controller (mit Revision); id für einen Eintrag, detail für Smoke-Test-Werte.', inputSchema: obj({ id, ...common }), run: op('controller_outline') },
  { name: 'controller_create', title: 'Controller anlegen', readOnly: false, description: 'Legt content/controllers/<id>.json an (Standardwerte + config). Validiert in der Engine und meldet Smoke-Test-Werte (Geh-/Renntempo, Sprunghöhe).', inputSchema: obj({ id, label: str('Anzeigename'), config: numberMap, dryRun: writeArgs.dryRun, max: common.max }, ['id']), run: op('controller_create') },
  { name: 'controller_update', title: 'Controller ändern', readOnly: false, description: 'Ändert Parameter eines gespeicherten Controllers. Benötigt expectedRevision (sonst REVISION_REQUIRED, bei Abweichung REVISION_CONFLICT).', inputSchema: obj({ id, label: str('Anzeigename'), changes: numberMap, ...writeArgs, max: common.max }, ['id', 'changes']), run: op('controller_update') },
  { name: 'camera_outline', title: 'Kamera-Übersicht', readOnly: true, description: 'Kameramodi mit Parametern, eingebaute Presets und gespeicherte Kameras; id zeigt ein Preset mit Smoke-Test.', inputSchema: obj({ id: str('Preset-id'), ...common }), run: op('camera_outline') },
  {
    name: 'camera_apply', title: 'Kamera anwenden', readOnly: false, description: 'Legt eine Kamera aus einem Basis-Preset an oder ändert sie (content/cameras/<id>.json). Prüft Parameter gegen den Modus und simuliert 2 s.',
    inputSchema: obj({ id, base: str('Basis-Preset-id (bei neuen Einträgen)'), label: str('Anzeigename'), params: { type: 'object', additionalProperties: true }, fov: obj({ boost: num('Grad'), speed: num('m/s'), rate: num('1/s') }), shake: obj({ amplitude: num('m'), roll: num('rad'), frequency: num('Hz'), decay: num('1/s') }), transition: num('s'), ...writeArgs, max: common.max }, ['id']),
    run: op('camera_apply'),
  },
  { name: 'animations_similar', title: 'Ähnliche Animationen', readOnly: true, description: 'Clips nach Ähnlichkeit des Bewegungsprofils sortiert.', inputSchema: obj({ clip: str('Clip-Name, z. B. Walk'), max: common.max }, ['clip']), run: op('animations_similar') },
  { name: 'animation_outline', title: 'Animations-Übersicht', readOnly: true, description: 'Asset (Lizenz, Rig-Check), Clips, Presets; preset zeigt Zustände und Übergänge eines Graphen.', inputSchema: obj({ preset: str('Preset- oder gespeicherte id'), ...common }), run: op('animation_outline') },
  {
    name: 'animation_apply', title: 'Animation anwenden', readOnly: false, description: 'Speichert eine Anpassung eines Animations-Presets (Clip/Tempo je Zustand, Übergangszeiten) als content/animations/<id>.json, validiert gegen die Clips und simuliert den Graphen.',
    inputSchema: obj({
      id, base: str('Basis-Preset, Standard character.locomotion'),
      states: { type: 'object', additionalProperties: obj({ clip: str('Clip'), speedRef: num('m/s bei Tempo 1'), speedMin: num('min. Tempo'), speedMax: num('max. Tempo') }) },
      transitions: { type: 'array', maxItems: 50, items: obj({ from: str('Zustand oder *'), to: str('Zustand'), duration: { type: 'number', minimum: 0, maximum: 5 } }, ['from', 'to', 'duration']) },
      ...writeArgs, max: common.max,
    }, ['id']),
    run: op('animation_apply'),
  },
];

// --- Input validation -------------------------------------------------------------

export function validate(value: unknown, schema: Schema, path = 'arguments'): string[] {
  const errors: string[] = [];
  const t = schema.type;
  const isObj = value !== null && typeof value === 'object' && !Array.isArray(value);
  if (t === 'object' && !isObj) return [`${path}: Objekt erwartet`];
  if (t === 'array' && !Array.isArray(value)) return [`${path}: Liste erwartet`];
  if (t === 'string' && typeof value !== 'string') return [`${path}: Text erwartet`];
  if (t === 'boolean' && typeof value !== 'boolean') return [`${path}: true/false erwartet`];
  if ((t === 'number' || t === 'integer') && (typeof value !== 'number' || !Number.isFinite(value))) return [`${path}: Zahl erwartet`];
  if (t === 'integer' && !Number.isInteger(value)) return [`${path}: ganze Zahl erwartet`];
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: erlaubt sind ${schema.enum.join(', ')}`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: <= ${schema.maximum}`);
  }
  if (typeof value === 'string') {
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: höchstens ${schema.maxLength} Zeichen`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: Format ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: höchstens ${schema.maxItems} Einträge`);
    if (schema.items) value.forEach((v, i) => errors.push(...validate(v, schema.items!, `${path}[${i}]`)));
  }
  if (isObj) {
    const o = value as Record<string, unknown>;
    for (const r of schema.required ?? []) if (o[r] === undefined) errors.push(`${path}.${r}: fehlt`);
    for (const [k, v] of Object.entries(o)) {
      const p = schema.properties?.[k];
      if (p) errors.push(...validate(v, p, `${path}.${k}`));
      else if (schema.additionalProperties === false) errors.push(`${path}.${k}: unbekannt`);
      else if (typeof schema.additionalProperties === 'object') errors.push(...validate(v, schema.additionalProperties, `${path}.${k}`));
    }
  }
  return errors;
}

// --- JSON-RPC ------------------------------------------------------------------------

interface Request {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const reply = (id: Request['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const error = (id: Request['id'], code: number, message: string, data?: unknown) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } });

export async function handle(msg: Request): Promise<object | null> {
  const isRequest = msg.id !== undefined && msg.id !== null;
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return isRequest ? error(msg.id, -32600, 'Invalid Request') : null;
  if (!isRequest) return null; // notifications (initialized, cancelled, …) need no answer
  const p = msg.params ?? {};
  switch (msg.method) {
    case 'initialize': {
      const asked = String(p.protocolVersion ?? '');
      return reply(msg.id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: 'Werkzeuge für Kern (Rust/WASM). Ergebnisse sind kompaktes JSON mit stabilen IDs; Listen sind mit max/more begrenzt, detail=true liefert mehr. Schreibende Werkzeuge brauchen expectedRevision und unterstützen dryRun. Forma hat einen eigenen MCP-Server.',
      });
    }
    case 'ping':
      return reply(msg.id, {});
    case 'tools/list':
      return reply(msg.id, {
        tools: TOOLS.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: t.name === 'kern_update', idempotentHint: t.readOnly, openWorldHint: false },
        })),
      });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === p.name);
      if (!tool) return error(msg.id, -32602, `Unknown tool: ${String(p.name)}`, { code: 'TOOL_UNKNOWN' });
      const args = (p.arguments ?? {}) as Record<string, unknown>;
      const problems = validate(args, tool.inputSchema);
      if (problems.length) return error(msg.id, -32602, 'Invalid arguments', { code: 'INPUT_INVALID', errors: problems.slice(0, 10) });
      let result: Record<string, unknown>;
      try {
        result = (await tool.run(args)) as Record<string, unknown>;
      } catch (e) {
        result = { ok: false, code: 'INTERNAL', error: (e as Error).message };
      }
      if (!result.ok && !result.code) result.code = 'OP_FAILED';
      result.serverVersion = SERVER_INFO.version;
      result.opsVersion ??= OPS_VERSION;
      let text = JSON.stringify(result);
      if (text.length > MAX_RESULT_CHARS) {
        result = { ok: false, code: 'RESULT_TOO_LARGE', error: `Ergebnis ${text.length} Zeichen; max/detail verkleinern`, serverVersion: SERVER_INFO.version };
        text = JSON.stringify(result);
      }
      return reply(msg.id, { content: [{ type: 'text', text }], structuredContent: result, isError: !result.ok });
    }
    default:
      return error(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

/** Serial request loop over stdio (one JSON message per line). */
export function serve(input = process.stdin, output = process.stdout): void {
  const rl = createInterface({ input, crlfDelay: Infinity });
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    queue = queue.then(async () => {
      let msg: Request;
      try {
        msg = JSON.parse(line);
      } catch {
        output.write(`${JSON.stringify(error(null, -32700, 'Parse error'))}\n`);
        return;
      }
      if (Array.isArray(msg)) {
        output.write(`${JSON.stringify(error(null, -32600, 'Batches are not supported'))}\n`);
        return;
      }
      const res = await handle(msg);
      if (res) output.write(`${JSON.stringify(res)}\n`);
    });
  });
}

if (process.argv[1] && /engine-mcp\.ts$/.test(process.argv[1])) serve();
