use super::*;
use std::process::Stdio;
use tokio::{
    io::AsyncWriteExt,
    process::Command,
    time::{Duration, timeout},
};

const UNAVAILABLE: Error = StatusCode::SERVICE_UNAVAILABLE;
const LIMIT: i64 = 256 * 1024 * 1024;
static WORKERS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);

pub(super) async fn package(
    State(app): State<App>,
    Player(owner, _): Player,
    Path((id, hash)): Path<(String, String)>,
) -> Result<([(&'static str, &'static str); 1], Json<Value>), Error> {
    let files:Value=sqlx::query_scalar("SELECT files FROM studio_islands i JOIN studio_projects p ON p.id=i.project WHERE player=$1 AND project=$2 AND hash=$3 AND NOT deleted")
        .bind(owner).bind(id).bind(hash).fetch_optional(&app.db).await.map_err(db)?.ok_or(MISSING)?;
    Ok((
        [("cache-control", "private, no-store")],
        Json(json!({"files":files})),
    ))
}

async fn generate(input: Value) -> Result<Value, Error> {
    run_tool(
        "FORMA_ROOT",
        &["--import", "tsx", "tools/studio-account.ts"],
        input,
    )
    .await
}

pub(super) async fn run_tool(root: &str, args: &[&str], input: Value) -> Result<Value, Error> {
    let _permit = WORKERS.try_acquire().map_err(|_| UNAVAILABLE)?;
    let dir = env::var(root).map_err(|_| UNAVAILABLE)?;
    let mut command = Command::new("node");
    command
        .current_dir(dir)
        .args(args)
        .env_clear()
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .kill_on_drop(true);
    for name in [
        "PATH",
        "SystemRoot",
        "TEMP",
        "TMP",
        "TMPDIR",
        "USERPROFILE",
        "LOCALAPPDATA",
    ] {
        if let Some(value) = env::var_os(name) {
            command.env(name, value);
        }
    }
    timeout(Duration::from_secs(30), async {
        let mut child = command.spawn().map_err(|_| UNAVAILABLE)?;
        child
            .stdin
            .take()
            .ok_or(UNAVAILABLE)?
            .write_all(input.to_string().as_bytes())
            .await
            .map_err(|_| UNAVAILABLE)?;
        let out = child.wait_with_output().await.map_err(|_| UNAVAILABLE)?;
        if out.status.code() == Some(2) {
            return Err(INVALID);
        }
        if !out.status.success() {
            return Err(UNAVAILABLE);
        }
        if out.stdout.len() > 32 * 1024 * 1024 {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
        serde_json::from_slice(&out.stdout).map_err(|_| UNAVAILABLE)
    })
    .await
    .map_err(|_| UNAVAILABLE)?
}

pub(super) async fn prepare(
    tx: &mut Tx,
    owner: &str,
    id: &str,
    head: i64,
    p: &mut Value,
) -> Result<bool, Error> {
    let cmd = p.as_object_mut().ok_or(INVALID)?.remove("forma");
    let old = if head == 0 {
        Value::Null
    } else {
        snapshot(tx, owner, id, head).await?
    };
    let world = &old["definition"]["pin"]["world"]["id"];
    let prompt = cmd
        .as_ref()
        .and_then(|v| v.get("prompt"))
        .and_then(Value::as_str);
    let prior = &old["definition"]["layout"];
    let layout = if prompt.is_some() {
        Some(prior)
    } else {
        cmd.as_ref().filter(|v| v.is_object())
    };
    if layout.is_some_and(|v| v.to_string().len() > 32768) {
        return Err(INVALID);
    }
    let island = world == "marea" || world == "studio";
    let (key, previous, extra, seconds) = if island {
        let mut expected = old["definition"].clone();
        let seconds = p["definition"]["seconds"].as_i64().ok_or(INVALID)?;
        expected["seconds"] = json!(seconds);
        if !matches!(seconds, 60 | 90) || p["definition"] != expected {
            return Err(INVALID);
        }
        let Some(cmd) = &cmd else { return Ok(true) };
        let extra = if world == "studio" {
            if layout.is_none() {
                return Err(INVALID);
            }
            false
        } else {
            let value = cmd.as_bool().ok_or(INVALID)?;
            if expected["extra"] == value {
                return Err(INVALID);
            }
            value
        };
        let (key,archive,checksum,base)=sqlx::query_as::<_,(String,String,String,i64)>("SELECT namespace,archive,checksum,revision FROM studio_islands WHERE project=$1 ORDER BY revision DESC LIMIT 1")
            .bind(id).fetch_one(&mut **tx).await.map_err(db)?;
        (
            key,
            json!({"archive":archive,"checksum":checksum,"base":base,"revision":expected["pin"]["world"]["revision"],"extra":extra}),
            extra,
            seconds,
        )
    } else {
        let Some(cmd) = &cmd else { return Ok(false) };
        if head != 0 || (cmd != "marea" && layout.is_none()) || p.get("definition").is_some() {
            return Err(INVALID);
        }
        (Uuid::new_v4().to_string(), Value::Null, false, 60)
    };
    let result = generate(
        json!({"owner":owner,"id":key,"previous":previous,"layout":layout,"prompt":prompt}),
    )
    .await?;
    let pin = &result["pin"];
    let expected_id = if layout.is_some() { "studio" } else { "marea" };
    if pin["world"]["id"] != expected_id || !result["files"].is_object() {
        return Err(UNAVAILABLE);
    }
    sqlx::query("INSERT INTO studio_islands(project,hash,revision,namespace,archive,checksum,files) VALUES($1,$2,$3,$4,$5,$6,$7)")
        .bind(id).bind(pin["manifestHash"].as_str().ok_or(UNAVAILABLE)?)
        .bind(pin["world"]["revision"].as_i64().ok_or(UNAVAILABLE)?).bind(key)
        .bind(result["archive"].as_str().ok_or(UNAVAILABLE)?).bind(result["checksum"].as_str().ok_or(UNAVAILABLE)?)
        .bind(&result["files"]).execute(&mut **tx).await.map_err(db)?;
    quota(tx, owner).await?;
    p["definition"] = json!({"schema":1,"game":"markerRound","kern":validation::CURRENT_KERN,"pin":pin,"spawn":"start","goals":["gate1","gate2","gate3"],"seconds":seconds,"extra":extra});
    if layout.is_some() {
        p["definition"]
            .as_object_mut()
            .ok_or(INVALID)?
            .remove("extra");
        let count = result["layout"]["markers"]
            .as_array()
            .ok_or(UNAVAILABLE)?
            .len();
        p["definition"]["goals"] =
            json!((1..count).map(|i| format!("gate{i}")).collect::<Vec<_>>());
        if head == 0 {
            p["title"] = result["layout"]["name"].clone();
        }
        p["definition"]["layout"] = result["layout"].clone();
    }
    Ok(true)
}

pub(super) async fn quota(tx: &mut Tx, owner: &str) -> Result<(), Error> {
    let size:i64=sqlx::query_scalar("SELECT COALESCE(sum(octet_length(archive)+octet_length(files::text)),0)::bigint FROM studio_islands i JOIN studio_projects p ON p.id=i.project WHERE player=$1")
        .bind(owner).fetch_one(&mut **tx).await.map_err(db)?;
    if size > LIMIT {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    Ok(())
}
