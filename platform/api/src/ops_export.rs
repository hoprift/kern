//! Optional, read-only projection of platform data for a separately deployed staff console.
use crate::{App, Error, StatusCode, ops_games, ops_profiles};
use reqwest::{Client, Url, redirect};
use serde_json::{Value, json};
use std::{env, sync::LazyLock, time::Duration};
use tokio::time::{MissedTickBehavior, interval};

const UNAVAILABLE: Error = StatusCode::SERVICE_UNAVAILABLE;
struct Exporter {
    client: Client,
    url: Url,
    token: String,
}

static EXPORTER: LazyLock<Result<Option<Exporter>, Error>> = LazyLock::new(|| {
    let (url, token) = match (env::var("OPS_INGEST_URL"), env::var("OPS_INGEST_TOKEN")) {
        (Err(env::VarError::NotPresent), Err(env::VarError::NotPresent)) => return Ok(None),
        (Ok(url), Ok(token)) => (Url::parse(&url).map_err(|_| UNAVAILABLE)?, token),
        _ => return Err(UNAVAILABLE),
    };
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(url.scheme() == "https" || (url.scheme() == "http" && local))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || token.len() < 32
    {
        return Err(UNAVAILABLE);
    }
    let client = Client::builder()
        .redirect(redirect::Policy::none())
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|_| UNAVAILABLE)?;
    Ok(Some(Exporter { client, url, token }))
});

pub fn enabled() -> bool {
    matches!(*EXPORTER, Ok(Some(_)))
}

pub async fn send(batch: Value) -> Result<(), Error> {
    let target = EXPORTER
        .as_ref()
        .map_err(|_| UNAVAILABLE)?
        .as_ref()
        .ok_or(UNAVAILABLE)?;
    let result = target
        .client
        .post(target.url.clone())
        .bearer_auth(&target.token)
        .json(&batch)
        .send()
        .await
        .map_err(|_| UNAVAILABLE)?;
    if result.status() == StatusCode::ACCEPTED {
        Ok(())
    } else {
        Err(UNAVAILABLE)
    }
}

async fn sync(app: &App, kind: &str) -> Result<(), Error> {
    let mut after = String::new();
    loop {
        let rows = match kind {
            "games" => ops_games::export(app, &after, 50).await?,
            _ => ops_profiles::export(app, &after, 50).await?,
        };
        if rows.is_empty() {
            break;
        }
        after = rows
            .last()
            .and_then(|row| row["id"].as_str())
            .ok_or(UNAVAILABLE)?
            .to_owned();
        let mut batch = Vec::new();
        let mut size = 0;
        for row in rows {
            let bytes = row.to_string().len() + 1;
            if !batch.is_empty() && size + bytes > 1_900_000 {
                send(json!({(kind): batch})).await?;
                batch.clear();
                size = 0;
            }
            size += bytes;
            batch.push(row);
        }
        send(json!({(kind):batch})).await?;
    }
    Ok(())
}

pub fn start(app: &App) -> Result<(), &'static str> {
    if EXPORTER
        .as_ref()
        .map_err(|_| "Invalid Ops ingestion settings")?
        .is_none()
    {
        return Ok(());
    }
    for kind in ["games", "players"] {
        let state = app.clone();
        tokio::spawn(async move {
            let mut tick = interval(Duration::from_secs(60));
            tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
            loop {
                tick.tick().await;
                if sync(&state, kind).await.is_err() {
                    eprintln!("Ops {kind} export failed, retrying on next interval");
                }
            }
        });
    }
    Ok(())
}
