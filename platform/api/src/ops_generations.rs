//! Best-effort telemetry for Studio generation attempts. Never forward a project or attachment.
use crate::ops_export;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::sync::{
    OnceLock,
    atomic::{AtomicU64, Ordering},
};
use std::{
    collections::{BTreeMap, HashMap},
    time::{Duration, Instant},
};
use tokio::sync::mpsc;

static QUEUE: OnceLock<mpsc::Sender<Vec<Value>>> = OnceLock::new();
static DROPPED: AtomicU64 = AtomicU64::new(0);

fn dropped(count: usize) {
    let count = count as u64;
    let total = DROPPED.fetch_add(count, Ordering::Relaxed) + count;
    eprintln!("Ops Studio telemetry lost {count} turns, {total} since startup");
}

fn sender() -> &'static mpsc::Sender<Vec<Value>> {
    QUEUE.get_or_init(|| {
        let (sender, mut receiver) = mpsc::channel::<Vec<Value>>(128);
        tokio::spawn(async move {
            while let Some(rows) = receiver.recv().await {
                let mut sent = false;
                for attempt in 0..3 {
                    if attempt > 0 {
                        tokio::time::sleep(Duration::from_millis(250 * attempt)).await;
                    }
                    if ops_export::send(json!({"generations":rows})).await.is_ok() {
                        sent = true;
                        break;
                    }
                }
                if !sent {
                    dropped(rows.len());
                }
            }
        });
        sender
    })
}

struct Turn {
    thread: [u8; 32],
    image_count: Option<usize>,
    client_ms: Option<u64>,
    prompt: String,
    reply: Option<String>,
    forma: bool,
}

#[derive(Default)]
pub struct Capture(Option<Run>);

struct Run {
    turns: Vec<Turn>,
    previous: Inventory,
    started: Instant,
    context: Context,
}

struct Context {
    owner: String,
    game: String,
    request: String,
    request_trace: Option<String>,
    changes: Option<Vec<Value>>,
    at: i64,
    prepare_start: Option<Duration>,
    prepare_end: Option<Duration>,
}

#[derive(Clone, Copy)]
enum Outcome {
    Committed(i64),
    Failed,
    Invalid,
    Cancelled,
}

// Keep the entire field private when it looks like a credential, embedded file or contact.
// Check before truncating so that a delimiter beyond the limit cannot hide a secret.
fn sanitize(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    if [
        "password",
        "passwd",
        "pwd",
        "secret",
        "token",
        "bearer",
        "authorization",
        "cookie",
        "api_key",
        "api-key",
        "apikey",
        "api key",
        "access_key",
        "private key",
        "sk-",
        "ghp_",
        "github_pat_",
        "eyj",
        "akia",
        "://",
        "data:",
        "@",
        "signature=",
    ]
    .iter()
    .any(|marker| lower.contains(marker))
        || text.split_whitespace().any(|word| word.len() > 96)
    {
        return "[redacted]".into();
    }
    text.chars()
        .filter(|c| !c.is_control() || c.is_whitespace())
        .take(4000)
        .collect()
}

fn turns(project: &Value) -> impl Iterator<Item = ([u8; 32], &str, &Value)> {
    let main = std::iter::once((None, &project["chat"]));
    let threads = project["threads"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|t| Some((Some(t["id"].as_str()?), &t["turns"])));
    main.chain(threads).flat_map(|(id, list)| {
        let key: [u8; 32] = Sha256::digest(serde_json::to_vec(&id).unwrap()).into();
        list.as_array()
            .into_iter()
            .flatten()
            .filter_map(move |t| Some((key, t["prompt"].as_str()?, t)))
    })
}

fn added(previous: &Value, project: &Value) -> Vec<Turn> {
    // Studio has no turn IDs. Count occurrences per conversation so regeneration of the
    // same text is preserved, while reordering threads or editing metadata emits nothing.
    let mut old = HashMap::new();
    for (thread, prompt, _) in turns(previous) {
        *old.entry((thread, prompt)).or_insert(0usize) += 1;
    }
    let mut added = Vec::new();
    let command = project.get("forma");
    let requested = project["forma"]["prompt"].as_str();
    let mut matching = None;
    for (thread, prompt, turn) in turns(project) {
        if let Some(n) = old.get_mut(&(thread, prompt))
            && *n > 0
        {
            *n -= 1;
            continue;
        }
        if requested.is_none_or(|p| p == prompt) {
            matching = Some(added.len());
        }
        added.push(Turn {
            thread,
            client_ms: turn["clientProcessingMs"]
                .as_u64()
                .filter(|ms| *ms <= 3_600_000),
            image_count: turn["images"].as_array().map(Vec::len),
            prompt: sanitize(prompt),
            reply: turn["reply"].as_str().map(sanitize),
            forma: false,
        });
    }
    if command.is_some() {
        if let Some(index) = matching {
            added[index].forma = true;
        } else if let Some(prompt) = requested {
            added.push(Turn {
                thread: Sha256::digest(b"forma").into(),
                image_count: None,
                client_ms: None,
                prompt: sanitize(prompt),
                reply: None,
                forma: true,
            });
        }
    }
    added
}

// Keep only fingerprints of recognized game fields and revisions. No user-provided
// names, arbitrary project keys, attachments or file contents enter the change list.
type Inventory = BTreeMap<(&'static str, String), [u8; 32]>;

fn inventory(project: &Value) -> Inventory {
    let mut items = Inventory::new();
    let definition = &project["definition"];
    for (object, fields) in [
        (
            project,
            &["title", "mode", "difficulty", "theme", "playerMode"][..],
        ),
        (definition, &["spawn", "goals", "seconds", "extra"]),
        (&definition["pin"], &["world"]),
        (
            &definition["layout"],
            &[
                "ground", "road", "markers", "items", "width", "depth", "strokes", "water",
                "paths", "ordered", "target",
            ],
        ),
    ] {
        for &field in fields {
            if let Some(value) = object.get(field) {
                items.insert(
                    ("component", field.into()),
                    Sha256::digest(value.to_string()).into(),
                );
            }
        }
    }
    if let Some(assets) = definition["pin"]["assets"].as_object() {
        for (key, revision) in assets {
            if let Ok(id) = uuid::Uuid::parse_str(key)
                && let Some(revision) = revision.as_u64()
            {
                items.insert(
                    ("asset", id.to_string()),
                    Sha256::digest(revision.to_be_bytes()).into(),
                );
            }
        }
    }
    // Manifest IDs can contain free text. Use stable opaque identifiers instead.
    if let Some(files) = project["manifest"]["artifacts"].as_array() {
        for file in files.iter().filter_map(Value::as_str) {
            let hash = format!("{:x}", Sha256::digest(file));
            items.insert(("asset", format!("artifact-{}", &hash[..32])), [0; 32]);
        }
    }
    items
}

fn diff(before: &Inventory, mut after: Inventory) -> Option<Vec<Value>> {
    let mut changes = Vec::new();
    for (key @ (kind, id), old) in before {
        let action = match after.remove(key) {
            Some(new) if new == *old => continue,
            Some(_) => "modified",
            None => "removed",
        };
        changes.push(json!({"kind": kind, "id": id, "action": action}));
    }
    for ((kind, id), _) in after {
        changes.push(json!({"kind": kind, "id": id, "action": "created"}));
    }
    // Omit an oversized diff instead of sending a partial list as a complete one.
    (changes.len() <= 512).then_some(changes)
}

impl Capture {
    pub fn start(
        &mut self,
        previous: &Value,
        project: &Value,
        at: i64,
        owner: &str,
        game: &str,
        request: &str,
    ) {
        if !ops_export::enabled() {
            return;
        }
        let turns = added(previous, project);
        if turns.is_empty() {
            return;
        }
        self.0 = Some(Run {
            turns,
            previous: inventory(previous),
            started: Instant::now(),
            context: Context {
                owner: owner.into(),
                game: game.into(),
                request: request.into(),
                request_trace: crate::ops_requests::trace_id(),
                changes: None,
                at,
                prepare_start: None,
                prepare_end: None,
            },
        });
    }

    pub fn preparing(&mut self) {
        if let Some(run) = &mut self.0 {
            run.context.prepare_start = Some(run.started.elapsed());
        }
    }

    pub fn prepared(&mut self) {
        if let Some(run) = &mut self.0 {
            run.context.prepare_end = Some(run.started.elapsed());
        }
    }

    pub fn committed(&mut self, version: i64, saved: &Value) {
        if let Some(run) = &mut self.0 {
            run.context.changes = diff(&run.previous, inventory(saved));
        }
        self.finish(Outcome::Committed(version));
    }

    pub fn failed(&mut self, invalid: bool) {
        self.finish(if invalid {
            Outcome::Invalid
        } else {
            Outcome::Failed
        });
    }

    fn finish(&mut self, outcome: Outcome) {
        let Some(run) = self.0.take() else { return };
        let elapsed = run.started.elapsed();
        if tokio::runtime::Handle::try_current().is_err() {
            dropped(run.turns.len());
            return;
        }
        // Never hold a slot across a save. Only finished, sanitized batches enter the queue.
        let mut turns = run.turns.iter().enumerate();
        loop {
            let rows: Vec<_> = turns
                .by_ref()
                .take(16)
                .map(|(index, turn)| turn.record(&run.context, index, outcome, elapsed))
                .collect();
            if rows.is_empty() {
                break;
            }
            if let Err(error) = sender().try_send(rows) {
                dropped(error.into_inner().len());
            }
        }
    }
}

impl Drop for Capture {
    fn drop(&mut self) {
        // A dropped request future never returned an error or confirmed a commit.
        self.finish(if std::thread::panicking() {
            Outcome::Failed
        } else {
            Outcome::Cancelled
        });
    }
}

impl Turn {
    fn record(
        &self,
        context: &Context,
        index: usize,
        outcome: Outcome,
        elapsed: Duration,
    ) -> Value {
        let Context {
            owner,
            game,
            request,
            request_trace,
            changes,
            at,
            prepare_start,
            prepare_end,
        } = context;
        let session = Sha256::digest(serde_json::to_vec(&(owner, game, &self.thread)).unwrap());
        // Ops upserts by trace ID. A retry of the same Studio receipt replaces its earlier outcome.
        let trace = Sha256::digest(serde_json::to_vec(&(owner, game, request, index)).unwrap());
        let ms = |time: Duration| time.as_secs_f64() * 1000.;
        let total = ms(elapsed);
        let (status, output) = match outcome {
            Outcome::Committed(n) => ("success", format!("Saved version {n}")),
            Outcome::Failed => ("failed", "Generation failed".into()),
            Outcome::Invalid => ("failed", "Validation failed".into()),
            Outcome::Cancelled => ("cancelled", "Generation cancelled".into()),
        };
        let mut operations = Vec::new();
        let mut operation = |service: &str,
                             name: &str,
                             start: f64,
                             end: f64,
                             input: &str,
                             output: &str,
                             status: &str| {
            operations.push(json!({
                "service":service,"name":name,"startMs":start,"durationMs":end-start,
                "status":status,"input":input,"output":output,"retry":false,
                "inputTokens":0,"outputTokens":0,"cachedTokens":0,"reasoningTokens":0,"costUsd":0
            }));
        };
        if self.forma
            && let Some(start) = *prepare_start
        {
            operation(
                "Forma",
                "island.prepare",
                ms(start),
                prepare_end.map_or(total, ms),
                "Studio world command",
                if prepare_end.is_some() {
                    "World prepared"
                } else {
                    &output
                },
                if prepare_end.is_some() {
                    "success"
                } else {
                    status
                },
            );
        }
        if index == 0 && (!self.forma || prepare_start.is_none() || prepare_end.is_some()) {
            operation(
                "Kern",
                "studio.save",
                if self.forma {
                    prepare_end.map_or(0., ms)
                } else {
                    0.
                },
                total,
                "Studio turn",
                &output,
                status,
            );
        }
        // Studio reports only the local computation before saving. Keep it
        // distinguishable from server timings and never use it for charges.
        let client = self.client_ms.unwrap_or_default() as f64;
        if self.client_ms.is_some() {
            for op in &mut operations {
                op["startMs"] = json!(op["startMs"].as_f64().unwrap_or_default() + client);
            }
            operations.insert(0,json!({
                "service":"Studio","name":"prompt.local","startMs":0,"durationMs":client,
                "status":"success","input":"Studio prompt","output":"Client-reported processing time",
                "retry":false,"inputTokens":0,"outputTokens":0,"cachedTokens":0,"reasoningTokens":0,"costUsd":0
            }));
        }
        // Studio processing, world preparation and persistence are sequential here.
        for (i, step) in operations.iter_mut().enumerate() {
            step["id"] = json!(format!("step-{i}"));
            if i > 0 {
                step["dependsOn"] = json!([format!("step-{}", i - 1)]);
            }
            if step["status"] == "failed" {
                step["error"] = match outcome {
                    Outcome::Invalid => json!({"code":"VALIDATION_FAILED","category":"validation"}),
                    _ => json!({"code":"GENERATION_FAILED","category":"internal"}),
                };
            }
        }
        let mut row = json!({
            "traceId":format!("{trace:x}"),"sessionId":format!("{session:x}"),
            "playerId":owner,"gameId":game,"at":at,
            "model":"Studio local rules","config":if self.client_ms.is_some() {"Local processing and save, excluding network"} else {"Server save timing only"},
            "prompt":self.prompt,"durationMs":total+client,"status":status,"charged":0,"operations":operations
        });
        row["release"] = json!(concat!("Kern API ", env!("CARGO_PKG_VERSION")));
        if let Some(trace) = request_trace {
            row["requestTraceId"] = json!(trace);
        }
        if let Outcome::Committed(version) = outcome {
            row["version"] = json!(version.to_string());
            // A batch of chat turns shares one save. Record its net diff only once.
            if index == 0
                && let Some(changes) = changes
                && let Some(save) = row["operations"]
                    .as_array_mut()
                    .and_then(|ops| ops.iter_mut().find(|op| op["name"] == "studio.save"))
            {
                save["changes"] = json!(changes);
            }
            if let Some(reply) = &self.reply {
                row["response"] = json!(reply);
            }
        }
        row["request"] = json!({"kind": if self.forma { "forma" } else { "studio" }});
        if let Some(count) = self.image_count {
            row["request"]["imageCount"] = json!(count);
        }
        row
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn context() -> Context {
        Context {
            owner: "player".into(),
            game: "game".into(),
            request: "receipt".into(),
            request_trace: None,
            changes: None,
            at: 123,
            prepare_start: Some(Duration::ZERO),
            prepare_end: Some(Duration::from_millis(12)),
        }
    }

    #[test]
    fn only_a_committed_save_reports_the_net_game_diff_once() {
        let asset = "11111111-2222-3333-4444-555555555555";
        let before = json!({"theme":"Forest", "difficulty":"Easy", "definition":{"pin":{"assets":{(asset):1}}}});
        let saved = json!({
            "chat":[{"prompt":"Build"}], "theme":"Ocean", "untrusted":"private",
            "definition":{"pin":{"assets":{(asset):2,"private":1}}, "seconds":60},
            "manifest":{"artifacts":["private archive"]}, "files":{"private":"data:image/private"}
        });
        let mut ctx = context();
        ctx.changes = diff(&inventory(&before), inventory(&saved));
        let turn = &added(&before, &saved)[0];
        let op = |index, outcome| {
            turn.record(&ctx, index, outcome, Duration::ZERO)["operations"][0].clone()
        };
        let changes = op(0, Outcome::Committed(2))["changes"].clone();
        let entries = changes.as_array().unwrap();
        assert_eq!(entries.len(), 5);
        assert!(entries.contains(&json!({"kind":"asset","id":asset,"action":"modified"})));
        assert!(
            entries.contains(&json!({"kind":"component","id":"difficulty","action":"removed"}))
        );
        assert!(entries.contains(&json!({"kind":"component","id":"seconds","action":"created"})));
        assert!(!changes.to_string().contains("private"));
        assert!(!changes.to_string().contains("Ocean"));
        assert_eq!(diff(&inventory(&saved), inventory(&saved)), Some(vec![]));
        assert!(op(1, Outcome::Committed(2)).get("changes").is_none());
        let next = turn.record(&ctx, 1, Outcome::Committed(2), Duration::from_millis(3));
        assert!(
            next["operations"]
                .as_array()
                .unwrap()
                .iter()
                .all(|op| op["name"] != "studio.save")
        );
        assert!(op(0, Outcome::Failed).get("changes").is_none());
        assert!(op(0, Outcome::Cancelled).get("changes").is_none());
    }

    #[test]
    fn interrupted_preparation_and_failed_saves_never_claim_a_commit() {
        let project = json!({"forma":{"prompt":"Trees"},"chat":[{"prompt":"Trees","reply":"Done","status":"success"}]});
        let turns = added(&Value::Null, &project);
        let elapsed = Duration::from_millis(15);
        let mut ctx = context();
        let failed = turns[0].record(&ctx, 0, Outcome::Failed, elapsed);
        assert_eq!(failed["operations"][0]["status"], "success");
        assert_eq!(failed["operations"][1]["status"], "failed");
        assert_eq!(failed["status"], "failed");
        assert!(failed.get("version").is_none() && failed.get("response").is_none());
        let success = turns[0].record(&ctx, 0, Outcome::Committed(7), elapsed);
        assert_eq!(failed["traceId"], success["traceId"]);
        assert_ne!(
            failed["traceId"],
            turns[0].record(&ctx, 1, Outcome::Failed, elapsed)["traceId"]
        );
        ctx.prepare_end = None;
        ctx.prepare_start = Some(Duration::from_millis(2));
        for (outcome, status) in [
            (Outcome::Failed, "failed"),
            (Outcome::Cancelled, "cancelled"),
        ] {
            let row = turns[0].record(&ctx, 0, outcome, elapsed);
            assert_eq!(row["status"], status);
            assert_eq!(row["operations"].as_array().unwrap().len(), 1);
            assert_eq!(row["operations"][0]["service"], "Forma");
            assert_eq!(row["operations"][0]["status"], status);
            assert_eq!(row["operations"][0]["durationMs"], 13.);
            assert!(row.get("version").is_none() && row.get("response").is_none());
        }
    }

    #[test]
    fn new_turns_only_including_regeneration_and_reordered_threads() {
        let turn = json!({"prompt":"More trees","reply":"Trees added"});
        let before = json!({"chat":[turn],"threads":[{"id":"a","turns":[turn]}]});
        let after = json!({"chat":[turn,turn],"threads":[{"id":"b","turns":[turn]},{"id":"a","turns":[turn]}]});
        assert!(added(&before, &before).is_empty());
        assert!(added(&after, &before).is_empty());
        let delta = added(&before, &after);
        assert_eq!(delta.len(), 2);
        assert_ne!(delta[0].thread, delta[1].thread);
    }

    #[test]
    fn command_and_turn_share_one_record_without_client_metrics_or_attachments() {
        let project = json!({"forma":{"prompt":"Add gates"},"threads":[{"id":"private-id","turns":[{
            "prompt":"Add gates","reply":"secret=private-value","model":"fake-model","tokens":941,
            "charged":55,"status":"failed","images":["data:image/private"],"traceId":"fake-trace"
        }]}]});
        let delta = added(&Value::Null, &project);
        assert_eq!(delta.len(), 1);
        let row = delta[0].record(
            &context(),
            0,
            Outcome::Committed(7),
            Duration::from_millis(15),
        );
        assert_eq!(row["request"], json!({"kind":"forma","imageCount":1}));
        assert_eq!(row["prompt"], "Add gates");
        assert_eq!(row["response"], "[redacted]");
        assert_eq!(row["operations"][0]["service"], "Forma");
        assert_eq!(row["operations"][1]["durationMs"], 3.);
        assert_eq!(row["charged"], 0);
        assert_eq!(row["version"], "7");
        assert_eq!(row["status"], "success");
        assert_eq!(row["playerId"], "player");
        for marker in ["private", "fake-", "data:image"] {
            assert!(!row.to_string().contains(marker));
        }
    }

    #[test]
    fn client_timing_is_bounded_and_separate_from_server_time() {
        let turns = added(
            &Value::Null,
            &json!({"chat":[
                {"prompt":"Add lamp","reply":"Done","clientProcessingMs":40},
                {"prompt":"Add road","reply":"Done","clientProcessingMs":3600001}
            ]}),
        );
        let row = turns[0].record(
            &context(),
            0,
            Outcome::Committed(1),
            Duration::from_millis(5),
        );
        assert_eq!(row["durationMs"], 45.);
        assert_eq!(row["operations"][1]["startMs"], 40.);
        assert_eq!(row["operations"][1]["durationMs"], 5.);
        assert!(turns[1].client_ms.is_none());
    }

    #[test]
    fn standalone_commands_and_sensitive_fields() {
        let command = json!({"forma":{"prompt":"Add a pier"}});
        let delta = added(&Value::Null, &command);
        assert_eq!(delta[0].prompt, "Add a pier");
        assert!(delta[0].reply.is_none());
        for text in [
            "Bearer abc",
            "alice@example.org",
            "API_KEY = abc",
            "https://example.org",
        ] {
            assert_eq!(sanitize(text), "[redacted]");
        }
        assert_eq!(sanitize("More trees 🌳"), "More trees 🌳");
    }
}
