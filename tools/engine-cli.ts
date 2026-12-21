// CLI for the local engine operations (see engine-ops.ts).
//
//   node tools/engine-cli.ts <op> [--max N] [--detail] [--key value …]
//   node tools/engine-cli.ts list
//
// Examples:
//   node tools/engine-cli.ts engine_status
//   node tools/engine-cli.ts engine_outline --module engine-core --detail --max 50
//   node tools/engine-cli.ts engine_diff --save
//   node tools/engine-cli.ts game_validate --rust
//   node tools/engine-cli.ts benchmark_run --suite collision --quick
//   node tools/engine-cli.ts replay_run --script handbrake_drift --save drift.rply
//   node tools/engine-cli.ts replay_run --file drift.rply
//
// Output: one JSON object on stdout. Exit code 0 if `ok`, 1 otherwise,
// 2 for usage errors.
import {sharedBench} from './shared-bench.ts';
import { OPS as BASE_OPS } from './engine-ops.ts';
import { EXT_OPS } from './engine-ops-ext.ts';

const OPS = { shared_bench:sharedBench, ...BASE_OPS, ...EXT_OPS };
type OpName = keyof typeof OPS;

const HELP: Record<OpName, string> = {
  game_assemble:'--prompt "Sammle drei Kristalle" [--ordered] [--target 0.75] | --input <JSON>',
  region_simulate:'--input <JSON mit plan, actions und until>',
  game_capabilities:'',
  game_blueprint:'--file plan.json | --prompt "Sammle, rette und verteidige das Lager" [--check | --save]',
  forma_mission:'--base <Dateiname.json> --prompt "Zwei weitere Wellen" [--save] | --mode prompt --prompt "Sammle zwei Pakete in Marea" [--save] | --prompt "Frostpine Pass" [--mode infiltration --barrier object28] [--seconds 90]',
  game_generate:'--prompt "Sammle drei Kristalle und öffne die Tür" [--id name --expectedRevision 0 --dryRun]',
  game_definition:'[--example sprint|vault|parkour|sentinels | --file spiel.json] [--id name --expectedRevision 0 --dryRun]',
  shared_bench:'Valley-Sichtabfragen messen',
  shared_check:'Strecken-Bot, Replay und Eingaben prüfen',
  shared_presets:'Gemeinsame Steuerung, Wetter, Effekte und Ton',
  engine_outline: '--module <id> --detail --max N   Module und öffentliche Items (stabile IDs)',
  engine_status: '                                 Build-/Paket-/Konfig-Status, WASM-Smoke-Lauf',
  engine_diff: '--save --detail --max N          Änderungen gegen .engine/baseline.json',
  game_validate: '--rust --detail --max N          Fahrtests, Replays, Forma-Pakete (+ cargo test)',
  benchmark_run: '--suite stress|vehicles|collision|physics|characters|all --quick --detail',
  replay_run: '--file x.rply | --script <id> [--save x.rply] --detail',
  engine_modules: '--detail --max N                 Module mit Dateien, Zeilen, Exporten',
  engine_dependencies: '--module <id> --detail          Abhängigkeitsgraph, Zyklen, Import-Hülle',
  game_preview: '--scene sandbox:pit-100|course|drive:<id>|forma:<welt> --frames N --size px',
  replay_compare: '--a script:accelerate --b script:turn_right | --a a.rply --b b.rply [--max N] [--detail]',
  controller_outline: '--id <id> --detail                Character-Parameter und gespeicherte Controller',
  controller_create: '(MCP: id, config, dryRun)',
  controller_update: '(MCP: id, expectedRevision, changes, dryRun)',
  camera_outline: '--id <id> --detail                Kamera-Presets und Modus-Parameter',
  camera_apply: '(MCP: id, base, params, expectedRevision, dryRun)',
  animations_similar: '--clip <name> --max N             ähnliche Clips',
  animation_outline: '--preset <id> --detail            Rig, Clips, Graph',
  animation_apply: '(MCP: id, base, states, transitions, expectedRevision, dryRun)',
};

function parseArgs(argv: string[]): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`unerwartetes Argument "${a}"`);
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = /^-?\d+(\.\d+)?$/.test(next) ? Number(next) : next;
      i++;
    }
  }
  return out;
}

// process.exitCode instead of process.exit(): exiting while stdout is still
// flushing into a pipe trips a libuv assertion on Windows.
async function main(): Promise<number> {
  const [op, ...rest] = process.argv.slice(2);
  if (!op || op === 'list' || op === 'help' || op === '--help') {
    console.log(JSON.stringify({ ops: Object.entries(HELP).map(([id, args]) => ({ id, args: args.trim() })) }, null, 2));
    return op ? 0 : 2;
  }
  if (!(op in OPS)) {
    console.log(JSON.stringify({ ok: false, error: `unbekannte Operation "${op}"`, ops: Object.keys(OPS) }));
    return 2;
  }
  let args: Record<string, string | number | boolean>;
  try {
    args = parseArgs(rest);
    if ((op==='game_assemble'||op==='region_simulate') && args.input!==undefined) {
      if(typeof args.input!=='string'||Object.keys(args).length!==1)throw Error('Nur --input mit JSON-Objekt angeben')
      const input=JSON.parse(args.input)
      if(!input||typeof input!=='object'||Array.isArray(input))throw Error('JSON-Objekt erwartet')
      args=input
    }
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: (e as Error).message }));
    return 2;
  }
  const source = (v:unknown) => typeof v!=='string' ? {} :
    v.startsWith('script:') ? {script:v.slice(7)} : {file:v};
  const result = await (OPS[op as OpName] as (a: object) => Promise<{ ok: boolean }>)(
    op==='replay_compare'?{...args,a:source(args.a),b:source(args.b)}:args);
  console.log(JSON.stringify(result, null, 2));
  return result.ok ? 0 : 1;
}

process.exitCode = await main();
