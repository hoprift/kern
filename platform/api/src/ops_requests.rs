use crate::{App, Uuid, ops_export};
use axum::{extract::Request, middleware::Next, response::Response};
use serde_json::{Value, json};
use std::sync::Mutex;
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::mpsc::{self, Sender};
use tokio::time::{MissedTickBehavior, interval};

#[derive(Default)]
struct Traffic {
    calls: u64,
    errors: u64,
    ms: f64,
}
static TRAFFIC: Mutex<Traffic> = Mutex::new(Traffic {
    calls: 0,
    errors: 0,
    ms: 0.,
});
tokio::task_local! { static REQUEST_TRACE: String; }

pub fn trace_id() -> Option<String> {
    REQUEST_TRACE.try_with(Clone::clone).ok()
}

static EVENTS: OnceLock<Sender<Value>> = OnceLock::new();
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn parent(input: &str) -> Option<(&str, &str)> {
    let mut fields = input.split('-');
    let (version, trace, span, flags) = (
        fields.next()?,
        fields.next()?,
        fields.next()?,
        fields.next()?,
    );
    if version != "00"
        || fields.next().is_some()
        || trace.len() != 32
        || span.len() != 16
        || flags.len() != 2
        || ![trace, span, flags].iter().all(|v| {
            v.bytes()
                .all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
        })
        || [trace, span].iter().any(|v| v.bytes().all(|b| b == b'0'))
    {
        return None;
    }
    Some((trace, span))
}

pub async fn observe(mut req: Request, next: Next) -> Response {
    let Some(queue) = EVENTS.get() else {
        return next.run(req).await;
    };
    let instant = Instant::now();
    let at = now();
    let context = req
        .headers()
        .get("traceparent")
        .and_then(|v| v.to_str().ok())
        .and_then(parent);
    let trace = context
        .map(|p| p.0.to_owned())
        .unwrap_or_else(|| Uuid::new_v4().simple().to_string());
    let span = Uuid::new_v4().simple().to_string()[..16].to_owned();
    let message = match req.uri().path() {
        p if p.starts_with("/api/studio/") => "studio.request",
        p if p.starts_with("/internal/games/") => "game.callback",
        p if p.starts_with("/api/games/") => "game.request",
        "/api/reports" => "report.submit",
        _ => "platform.request",
    };
    let mut event =
        json!({"at":at,"service":"Kern","traceId":trace,"spanId":span,"message":message});
    if let Some((_, id)) = context {
        event["parentSpanId"] = json!(id);
    }
    let header = format!("00-{trace}-{span}-01");
    if let Ok(value) = header.parse() {
        req.headers_mut().insert("traceparent", value);
    }
    let mut response = REQUEST_TRACE.scope(trace, next.run(req)).await;
    if let Ok(value) = header.parse() {
        response.headers_mut().insert("traceparent", value);
    }
    let ms = instant.elapsed().as_secs_f64() * 1000.;
    let code = response.status().as_u16();
    if let Ok(mut traffic) = TRAFFIC.lock() {
        traffic.calls += 1;
        traffic.errors += u64::from(code >= 500);
        traffic.ms += ms;
    }
    event["durationMs"] = json!(ms);
    event["statusCode"] = json!(code);
    event["level"] = json!(if code >= 500 {
        "error"
    } else if code >= 400 {
        "warn"
    } else {
        "info"
    });
    // Never hold up a request if the collector is unavailable.
    let _ = queue.try_send(event);
    response
}

pub fn start(app: App) {
    if !ops_export::enabled() {
        return;
    }
    let (sender, mut receiver) = mpsc::channel(4096);
    if EVENTS.set(sender).is_err() {
        return;
    }
    tokio::spawn(async move {
        let mut tick = interval(Duration::from_secs(5));
        tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
        tick.tick().await;
        let mut previous = Instant::now();
        loop {
            tick.tick().await;
            let seconds = previous.elapsed().as_secs_f64();
            previous = Instant::now();
            let traffic = std::mem::take(&mut *TRAFFIC.lock().unwrap_or_else(|e| e.into_inner()));
            let mut rows = Vec::new();
            while rows.len() < 1000 {
                let Ok(row) = receiver.try_recv() else {
                    break;
                };
                rows.push(row);
            }
            let mut batch = json!({"logs":rows});
            let probe = Instant::now();
            if sqlx::query("SELECT 1").execute(&app.db).await.is_ok() {
                let n = traffic.calls.max(1) as f64;
                batch["api"] = json!({"at":now(),"dbMs":probe.elapsed().as_secs_f64()*1000.,
                  "requestsPerSec":traffic.calls as f64/seconds, "latencyMs":traffic.ms/n,"errorPct":100.*traffic.errors as f64/n});
            } else if rows.is_empty() {
                continue;
            }
            if ops_export::send(batch).await.is_err() {
                eprintln!("Ops request telemetry unavailable");
            }
        }
    });
}

#[cfg(test)]
mod tests {
    #[test]
    fn trace_context_is_bounded() {
        let trace = "ab".repeat(16);
        let id = "12".repeat(8);
        let header = format!("00-{trace}-{id}-01");
        assert_eq!(super::parent(&header), Some((trace.as_str(), id.as_str())));
        for invalid in [
            format!("{header}-11"),
            header.to_uppercase(),
            header.replace(&trace, &"0".repeat(32)),
            header.replace(&id, "xyz"),
        ] {
            assert_eq!(super::parent(&invalid), None);
        }
    }
}
