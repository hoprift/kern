//! Native runner for the recorded simulation fixtures in `regression/`.
//!
//! A `*.fixture` script contains the initial state, the input sequence and
//! the watched values. The matching `*.expected` file is written only by
//! `node tools/regression-fixtures.ts --update` from the WASM build. The
//! Node test replays the same scripts through the real WASM module, so both
//! targets are held against one reference. Format: `docs/regression.md`.

use super::*;
use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::path::PathBuf;

/// `(checkpoint label, [(field, value)])`. Hashes stay hexadecimal text.
type Checkpoints = Vec<(String, Vec<(String, Value)>)>;

#[derive(Debug, Clone, PartialEq)]
enum Value {
    Number(f64),
    Hash(String),
}

impl std::fmt::Display for Value {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Number(n) => write!(f, "{n}"),
            Self::Hash(h) => f.write_str(h),
        }
    }
}

/// Contact totals since the start; a checkpoint must not miss a short hit.
#[derive(Debug, Default)]
struct Tally {
    events: [u32; 4],
    contacts: u32,
    impulse: f32,
}

struct Sim {
    engine: WasmEngine,
    tally: Tally,
}

impl Sim {
    fn step(&mut self) {
        self.engine.step();
        self.engine.sync_events();
        for event in self.engine.events.as_chunks::<EVENT_STRIDE>().0 {
            self.tally.events[event[0] as usize] += 1;
            self.tally.impulse = self.tally.impulse.max(event[3]);
        }
        self.tally.contacts += self.engine.contacts();
    }
}

/// `None`: bit equality including every state hash.
/// `Some(t)`: watched values within `t * max(1, |expected|)`.
type Tolerance = Option<f64>;

#[derive(Default)]
struct Run {
    tolerance: Option<Tolerance>,
    sims: BTreeMap<String, Sim>,
    packets: BTreeMap<String, Vec<f64>>,
    tables: BTreeMap<String, Vec<f64>>,
    ids: BTreeMap<String, u32>,
    watches: Vec<(String, Vec<String>)>,
    result: Checkpoints,
}

struct Args<'a> {
    words: std::slice::Iter<'a, String>,
    ids: &'a BTreeMap<String, u32>,
}

impl Args<'_> {
    fn number(&self, word: &str) -> f64 {
        match word.strip_prefix('$') {
            Some(name) => f64::from(*self.ids.get(name).unwrap_or_else(|| panic!("${name}?"))),
            None => word
                .parse()
                .unwrap_or_else(|_| panic!("not a number: {word}")),
        }
    }
    fn word(&mut self) -> &str {
        self.words.next().expect("missing argument")
    }
    fn n(&mut self) -> f64 {
        let word = self.words.next().expect("missing argument");
        self.number(word)
    }
    fn f(&mut self) -> f32 {
        self.n() as f32
    }
    fn u(&mut self) -> u32 {
        self.n() as u32
    }
    fn b(&mut self) -> bool {
        self.n() != 0.0
    }
    fn list(&mut self) -> Vec<f64> {
        let word = self.words.next().expect("missing list");
        let inner = word
            .strip_prefix('[')
            .and_then(|w| w.strip_suffix(']'))
            .unwrap_or_else(|| panic!("not a list: {word}"));
        inner
            .split(',')
            .filter(|w| !w.is_empty())
            .map(|w| self.number(w))
            .collect()
    }
    fn floats(&mut self) -> Vec<f32> {
        self.list().into_iter().map(|v| v as f32).collect()
    }
    fn words32(&mut self) -> Vec<u32> {
        self.list().into_iter().map(|v| v as u32).collect()
    }
    fn bytes(&mut self) -> Vec<u8> {
        self.list().into_iter().map(|v| v as u8).collect()
    }
    fn rest(&mut self) -> Vec<f64> {
        let mut out = Vec::new();
        while self.words.len() > 0 {
            out.push(self.n());
        }
        out
    }
}

/// Setup calls by bridge method name. Zero and `false` mean rejection.
fn call(e: &mut WasmEngine, method: &str, a: &mut Args<'_>) -> u32 {
    match method {
        "spawn" => e.spawn(a.f(), a.f(), a.f(), a.f()),
        "spawn_vehicle" => e.spawn_vehicle(a.f(), a.f(), a.f(), a.f()),
        "spawn_character" => e.spawn_character(a.f(), a.f(), a.f(), a.f(), &a.floats()),
        "add_static_box" => e.add_static_box(a.f(), a.f(), a.f(), a.f(), a.f(), a.f(), a.f()),
        "add_static_sphere" => e.add_static_sphere(a.f(), a.f(), a.f(), a.f()),
        "add_static_obb" => e.add_static_obb(
            a.f(),
            a.f(),
            a.f(),
            a.f(),
            a.f(),
            a.f(),
            a.f(),
            a.f(),
            a.f(),
            a.f(),
        ),
        "set_terrain" => e
            .set_terrain(a.u(), a.u(), a.f(), a.f(), a.f(), &a.floats(), &a.bytes())
            .into(),
        "set_gravity" => e.set_gravity(a.f(), a.f(), a.f()).into(),
        "set_velocity" => e.set_velocity(a.u(), a.f(), a.f(), a.f()).into(),
        "set_angular_velocity" => e.set_angular_velocity(a.u(), a.f(), a.f(), a.f()).into(),
        "apply_impulse" => e.apply_impulse(a.u(), a.f(), a.f(), a.f()).into(),
        "set_collider_sphere" => e.set_collider_sphere(a.u(), a.f(), a.f(), a.b()).into(),
        "set_collider_aabb" => e
            .set_collider_aabb(a.u(), a.f(), a.f(), a.f(), a.f(), a.b())
            .into(),
        "set_collider_obb" => e.set_collider_obb(a.u(), &a.floats()).into(),
        "set_collider_span" => e.set_collider_span(a.u(), a.f(), a.f(), a.f()).into(),
        "set_body" => e
            .set_body(a.u(), a.u(), a.f(), a.f(), a.f(), a.f(), a.f())
            .into(),
        "set_body_filter" => e.set_body_filter(a.u(), a.u(), a.u(), a.b()).into(),
        "enable_suspension" => e.enable_suspension(a.u()).into(),
        "enable_rewind" => e.enable_rewind(&a.words32()).into(),
        "configure_round" => e
            .configure_round(a.u(), &a.words32(), &a.floats(), &a.floats(), &a.words32())
            .into(),
        "configure_players" => e.configure_players(&a.bytes()).into(),
        "configure_game" => e
            .configure_game(a.u(), a.u(), a.u(), &a.floats(), &a.words32())
            .into(),
        "configure_combat" => e
            .configure_combat(a.f(), a.u(), a.u(), a.b(), &a.floats())
            .into(),
        "start_patrol" => e.start_patrol(a.u(), a.f(), a.f(), &a.floats()).into(),
        _ => panic!("unknown method {method}"),
    }
}

/// Watched value of the current state.
fn probe(sims: &mut BTreeMap<String, Sim>, kind: &str, a: &mut Args<'_>) -> f64 {
    let name = a.word().to_owned();
    let sim = sims
        .get_mut(&name)
        .unwrap_or_else(|| panic!("no engine {name}"));
    let e = &mut sim.engine;
    match kind {
        "entity" => e.entity_info(a.u())[a.u() as usize].into(),
        "character" => e.character_state(a.u())[a.u() as usize].into(),
        "telemetry" => {
            assert!(e.vehicle_telemetry(a.u()));
            e.telemetry[a.u() as usize].into()
        }
        "combat" => {
            let mut out = vec![0.0; a.u() as usize];
            assert!(e.combat_state(&mut out));
            out[a.u() as usize].into()
        }
        "game" => {
            let mut out = [0; 9];
            assert!(e.game_state(&mut out));
            out[a.u() as usize].into()
        }
        "standings" => {
            let mut out = vec![0; 11 * a.u() as usize];
            assert!(e.standings(&mut out));
            out[a.u() as usize].into()
        }
        "patrol" => {
            assert!(e.sync_patrol(None) > 0);
            e.patrol[a.u() as usize].into()
        }
        // Ticks into the past, two seats.
        "rewind_gap" => {
            let tick = e.tick() as u32 - a.u();
            e.rewind_gap(tick, a.u(), a.u())
                .expect("tick outside the history")
                .into()
        }
        // Ticks into the past, seat, direction, range, result index (-1 = miss).
        "rewind_ray" => {
            let tick = e.tick() as u32 - a.u();
            let hit = e.rewind_ray(tick, a.u(), &a.floats(), a.f());
            hit.get(a.u() as usize).map_or(-1.0, |&v| v.into())
        }
        "tally" => match a.word() {
            "begin" => sim.tally.events[0].into(),
            "end" => sim.tally.events[1].into(),
            "enter" => sim.tally.events[2].into(),
            "exit" => sim.tally.events[3].into(),
            "contacts" => sim.tally.contacts.into(),
            "impulse" => sim.tally.impulse.into(),
            other => panic!("unknown tally {other}"),
        },
        _ => panic!("unknown watch {kind}"),
    }
}

/// Same FNV-1a over 64-bit words as the engine state hash.
fn packet_hash(values: &[f64]) -> String {
    let mut hash = 0xCBF2_9CE4_8422_2325_u64;
    for byte in values.iter().flat_map(|v| v.to_bits().to_le_bytes()) {
        hash = (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01B3);
    }
    format!("{hash:016x}")
}

impl Run {
    fn apply(&mut self, function: &str, words: &[String]) {
        let mut a = Args {
            words: words.iter(),
            ids: &self.ids,
        };
        // `shooter_weapon`, `shooter_sight` and `race_stage` take an operation first.
        let op = match function {
            "shooter_weapon" | "shooter_sight" | "race_stage" => a.u(),
            _ => 0,
        };
        let name = a.word().to_owned();
        let table = |a: &mut Args<'_>| self.tables[a.word()].clone();
        let mut packet = self.packets.remove(&name).expect("unknown packet");
        let p = packet.as_mut_slice();
        let ok = match function {
            "road_tick" => road_tick(p),
            "shooter_motion" => shooter_motion(p, &table(&mut a)),
            "shot_batch" => shot_batch(&table(&mut a), p),
            "shooter_weapon" => shooter_weapon(op, p),
            "shooter_sight" => shooter_sight(op, p),
            "duel_tick" => duel_tick(p),
            "race_grid" => race_grid(p),
            "race_items" => race_items(p),
            "race_stage" => race_stage(op, p),
            _ => panic!("unknown function {function}"),
        };
        assert!(ok, "{function} rejected its packet");
        self.packets.insert(name, packet);
    }

    fn check(&mut self, label: &str) {
        let mut fields = Vec::new();
        for (field, source) in &self.watches {
            let mut a = Args {
                words: source[1..].iter(),
                ids: &self.ids,
            };
            let value = if source[0] == "packet" {
                self.packets[a.word()][a.u() as usize]
            } else {
                probe(&mut self.sims, &source[0], &mut a)
            };
            assert!(value.is_finite(), "{label} {field}: {value}");
            assert!(a.words.len() == 0, "{field}: unused watch arguments");
            fields.push((field.clone(), Value::Number(value)));
        }
        // Hashes last: a readable field names the cause before the hash does.
        for (name, sim) in &self.sims {
            fields.push((format!("{name}.hash"), Value::Hash(sim.engine.state_hash())));
        }
        for (name, packet) in &self.packets {
            fields.push((format!("{name}.hash"), Value::Hash(packet_hash(packet))));
        }
        self.result.push((label.to_owned(), fields));
    }

    fn line(&mut self, words: &[String]) {
        let ids = self.ids.clone();
        let mut a = Args {
            words: words[1..].iter(),
            ids: &ids,
        };
        match words[0].as_str() {
            "native" => {
                self.tolerance = Some(match a.word() {
                    "exact" => None,
                    "tolerance" => Some(a.n()),
                    other => panic!("unknown mode {other}"),
                });
                return;
            }
            "engine" => {
                let name = a.word().to_owned();
                let engine = WasmEngine::new(a.f(), a.n());
                let tally = Tally::default();
                self.sims.insert(name, Sim { engine, tally });
            }
            "call" | "make" => {
                let id = (words[0] == "make").then(|| a.word().to_owned());
                let name = a.word().to_owned();
                let method = a.word().to_owned();
                let sim = self.sims.get_mut(&name).expect("unknown engine");
                let result = call(&mut sim.engine, &method, &mut a);
                assert_ne!(result, 0, "{method}: {}", sim.engine.last_error);
                if let Some(id) = id {
                    self.ids.insert(id, result);
                }
            }
            "input" => {
                let sim = self.sims.get_mut(a.word()).expect("unknown engine");
                sim.engine.set_input(a.f(), a.f(), a.u());
            }
            "inputs" => {
                let sim = self.sims.get_mut(a.word()).expect("unknown engine");
                let packet: Vec<f32> = a.rest().into_iter().map(|v| v as f32).collect();
                assert!(sim.engine.set_inputs(&packet));
            }
            "step" => {
                let name = a.word().to_owned();
                let sim = self.sims.get_mut(&name).expect("unknown engine");
                for _ in 0..a.u() {
                    sim.step();
                }
            }
            "restore" => {
                let target = a.word().to_owned();
                let source = self.sims[a.word()].engine.clone();
                let sim = self.sims.get_mut(&target).expect("unknown engine");
                sim.engine.restore_prediction(&source);
            }
            "packet" | "table" => {
                let name = a.word().to_owned();
                let map = if words[0] == "packet" {
                    &mut self.packets
                } else {
                    &mut self.tables
                };
                map.insert(name, a.rest());
            }
            "zeros" => {
                let name = a.word().to_owned();
                self.packets.insert(name, vec![0.0; a.u() as usize]);
            }
            "put" => {
                let p = self.packets.get_mut(a.word()).expect("unknown packet");
                let at = a.u() as usize;
                let values = a.rest();
                p[at..at + values.len()].copy_from_slice(&values);
            }
            "copy" => {
                let target = a.word().to_owned();
                let to = a.u() as usize;
                let source = self.packets[a.word()].clone();
                let from = a.u() as usize;
                let n = a.u() as usize;
                self.packets.get_mut(&target).expect("unknown packet")[to..to + n]
                    .copy_from_slice(&source[from..from + n]);
            }
            "run" => {
                let count = a.u();
                let function = a.word().to_owned();
                for _ in 0..count {
                    self.apply(&function, &words[3..]);
                }
                return;
            }
            "watch" => {
                let field = a.word().to_owned();
                self.watches.push((field, words[2..].to_vec()));
                return;
            }
            "check" => {
                let label = a.word().to_owned();
                self.check(&label);
            }
            other => panic!("unknown command {other}"),
        }
        assert!(a.words.len() == 0, "unused arguments: {}", words.join(" "));
    }

    fn block(&mut self, lines: &[Vec<String>]) {
        let mut i = 0;
        while i < lines.len() {
            if lines[i][0] != "repeat" {
                self.line(&lines[i]);
                i += 1;
                continue;
            }
            // Not nested on purpose: scripts stay a flat input recording.
            let end = i + lines[i..]
                .iter()
                .position(|l| l[0] == "end")
                .expect("repeat without end");
            for _ in 0..lines[i][1].parse::<u32>().expect("repeat count") {
                self.block(&lines[i + 1..end]);
            }
            i = end + 1;
        }
    }
}

fn execute(script: &str) -> Run {
    let lines: Vec<Vec<String>> = script
        .lines()
        .map(|line| {
            let code = line.split('#').next().unwrap_or_default();
            code.split_whitespace().map(str::to_owned).collect()
        })
        .filter(|words: &Vec<String>| !words.is_empty())
        .collect();
    let mut run = Run::default();
    run.block(&lines);
    run
}

fn parse_expected(text: &str) -> Checkpoints {
    let mut out: Checkpoints = Vec::new();
    for line in text
        .lines()
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
    {
        if let Some(label) = line.strip_prefix("@ ") {
            out.push((label.to_owned(), Vec::new()));
            continue;
        }
        let (field, value) = line.split_once(' ').expect("field and value");
        let value = if field.ends_with(".hash") {
            Value::Hash(value.to_owned())
        } else {
            Value::Number(value.parse().expect("expected number"))
        };
        out.last_mut()
            .expect("checkpoint header")
            .1
            .push((field.to_owned(), value));
    }
    out
}

struct Report {
    /// First diverging checkpoint and field; later ones only repeat the cause.
    failure: Option<String>,
    fields: usize,
    identical: usize,
    /// Largest deviation relative to `max(1, |expected|)`.
    deviation: f64,
}

fn compare(
    name: &str,
    tolerance: Tolerance,
    expected: &Checkpoints,
    actual: &Checkpoints,
) -> Report {
    let mut report = Report {
        failure: None,
        fields: 0,
        identical: 0,
        deviation: 0.0,
    };
    let shape = |c: &Checkpoints| -> Vec<(String, Vec<String>)> {
        c.iter()
            .map(|(l, f)| (l.clone(), f.iter().map(|x| x.0.clone()).collect()))
            .collect()
    };
    if shape(expected) != shape(actual) {
        report.failure = Some(format!(
            "{name}: checkpoints or fields differ from the expected file. {HINT}"
        ));
        return report;
    }
    for (i, ((label, want), (_, got))) in expected.iter().zip(actual).enumerate() {
        let mut wrong = Vec::new();
        for ((field, e), (_, a)) in want.iter().zip(got) {
            let (same, ok, detail) = match (e, a) {
                (Value::Number(e), Value::Number(a)) => {
                    let scaled = (a - e).abs() / e.abs().max(1.0);
                    report.deviation = report.deviation.max(scaled);
                    let same = a.to_bits() == e.to_bits();
                    let ok = same || tolerance.is_some_and(|t| scaled <= t);
                    (same, ok, format!(", difference {:e}", a - e))
                }
                // A tolerance cannot apply to a hash. WASM still checks it exactly.
                _ => (e == a, e == a || tolerance.is_some(), String::new()),
            };
            report.fields += 1;
            report.identical += usize::from(same);
            if !ok {
                wrong.push(format!("{field}: expected {e}, got {a}{detail}"));
            }
        }
        if report.failure.is_none() && !wrong.is_empty() {
            let mut text = format!(
                "{name}: first divergence at checkpoint {}/{} \"{label}\", field {}",
                i + 1,
                expected.len(),
                wrong[0]
            );
            for other in &wrong[1..] {
                let _ = write!(text, "\n    also {other}");
            }
            let _ = write!(text, "\n  {HINT}");
            report.failure = Some(text);
        }
    }
    report
}

const HINT: &str = "Intended change? Rebuild the WASM package, then run \
                    `node tools/regression-fixtures.ts --update <name>`.";

#[test]
fn fixtures_match_the_recorded_reference() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("regression");
    let mut names: Vec<String> = std::fs::read_dir(&dir)
        .expect("fixture directory")
        .filter_map(|entry| {
            let file = entry.ok()?.file_name().into_string().ok()?;
            Some(file.strip_suffix(".fixture")?.to_owned())
        })
        .collect();
    names.sort();
    assert!(!names.is_empty(), "no fixtures in {}", dir.display());
    let mut failures = Vec::new();
    for name in &names {
        let read = |kind: &str| {
            std::fs::read_to_string(dir.join(format!("{name}.{kind}")))
                .unwrap_or_else(|e| panic!("{name}.{kind}: {e}. {HINT}"))
        };
        let run = execute(&read("fixture"));
        let tolerance = run.tolerance.expect("`native exact` or `native tolerance`");
        let report = compare(
            name,
            tolerance,
            &parse_expected(&read("expected")),
            &run.result,
        );
        // Visible with `cargo test -p engine-wasm regression -- --nocapture`.
        println!(
            "{name}: {}/{} fields bit-identical to WASM, largest scaled deviation {:e}, allowed {}",
            report.identical,
            report.fields,
            report.deviation,
            tolerance.map_or("0 (exact)".to_owned(), |t| format!("{t:e}")),
        );
        failures.extend(report.failure);
    }
    assert!(failures.is_empty(), "\n{}", failures.join("\n"));
}

#[test]
fn comparison_names_the_first_diverging_checkpoint_and_field() {
    let expected = parse_expected("@ a\nx 1\ne.hash 00\n@ b\nx 2\ny 3\ne.hash 01\n@ c\nx 4\n");
    assert_eq!(compare("t", None, &expected, &expected).failure, None);
    let mut actual = expected.clone();
    actual[1].1[1].1 = Value::Number(3.5);
    actual[1].1[2].1 = Value::Hash("02".into());
    actual[2].1[0].1 = Value::Number(9.0);
    let text = compare("t", None, &expected, &actual).failure.unwrap();
    assert!(
        text.contains("checkpoint 2/3 \"b\", field y: expected 3, got 3.5"),
        "{text}"
    );
    assert!(text.contains("also e.hash: expected 01, got 02"), "{text}");
    assert!(!text.contains("got 9"), "{text}");
    // A tolerance covers small numeric deviations and never hides large ones.
    actual[2].1[0].1 = Value::Number(4.0);
    assert_eq!(compare("t", Some(0.2), &expected, &actual).failure, None);
    assert!(
        compare("t", Some(0.1), &expected, &actual)
            .failure
            .is_some()
    );
}
