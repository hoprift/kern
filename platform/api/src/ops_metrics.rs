use axum::{
    Router,
    extract::{Request, State},
    middleware::{self, Next},
    response::Response,
};
use serde_json::{Value, json};
use sqlx::PgPool;
use std::{
    env,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::{
    sync::Mutex,
    time::{self, MissedTickBehavior},
};

#[derive(Default)]
struct Window {
    completed: u64,
    failures: u64,
    elapsed: Duration,
}

impl Window {
    fn record(&mut self, elapsed: Duration, failed: bool) {
        self.completed += 1;
        self.failures += u64::from(failed);
        self.elapsed += elapsed;
    }

    fn sample(&self, at: u128, interval: Duration, db: Duration) -> Value {
        let n = self.completed as f64;
        json!({"api":{
            "at":at,
            "requestsPerSec":n/interval.as_secs_f64(),
            "latencyMs":self.elapsed.as_secs_f64()*1000.0/n,
            "errorPct":self.failures as f64 * 100.0/n,
            "dbMs":db.as_secs_f64()*1000.0
        }})
    }
}

type Counters = Arc<Mutex<Window>>;

async fn measure(State(window): State<Counters>, req: Request, next: Next) -> Response {
    let start = Instant::now();
    let response = next.run(req).await;
    let elapsed = start.elapsed();
    window
        .lock()
        .await
        .record(elapsed, response.status().is_server_error());
    response
}

pub fn attach(routes: Router, db: PgPool) -> Router {
    if env::var("OPS_INTERNAL_ORIGIN").as_deref() != Ok("http://auth:5196") {
        return routes;
    }
    let Ok(token) = env::var("OPS_INGEST_TOKEN") else {
        return routes;
    };
    if token.trim().len() < 32 {
        return routes;
    }
    let Ok(client) = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(3))
        .build()
    else {
        eprintln!("Ops metrics unavailable");
        return routes;
    };
    let counters = Counters::default();
    let window = counters.clone();
    tokio::spawn(async move {
        let mut tick = time::interval(Duration::from_secs(15));
        tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
        tick.tick().await;
        let mut previous = Instant::now();
        loop {
            tick.tick().await;
            let stats = std::mem::take(&mut *window.lock().await);
            let now = Instant::now();
            let interval = now.duration_since(previous);
            previous = now;
            // With no responses there is no measured latency or error rate.
            if stats.completed == 0 || interval.is_zero() {
                continue;
            }
            let Ok(at) = SystemTime::now().duration_since(UNIX_EPOCH) else {
                continue;
            };
            // Do not queue telemetry ahead of application queries.
            let Some(mut conn) = db.try_acquire() else {
                continue;
            };
            let start = Instant::now();
            let probe = time::timeout(
                Duration::from_secs(2),
                sqlx::query("SELECT 1").execute(&mut *conn),
            )
            .await;
            let duration = start.elapsed();
            drop(conn);
            if !matches!(probe, Ok(Ok(_))) {
                continue;
            }
            let body = stats.sample(at.as_millis(), interval, duration);
            let result = client
                .post("http://auth:5196/api/ops/ingest")
                .bearer_auth(&token)
                .json(&body)
                .send()
                .await;
            if !result.is_ok_and(|r| r.status() == reqwest::StatusCode::ACCEPTED) {
                eprintln!("Ops API metrics delivery failed");
            }
        }
    });
    routes.layer(middleware::from_fn_with_state(counters, measure))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rates_and_means_use_the_real_window() {
        let mut stats = Window::default();
        stats.record(Duration::from_millis(5), false);
        stats.record(Duration::from_millis(15), true);
        assert_eq!(
            stats.sample(1234, Duration::from_secs(4), Duration::from_micros(500)),
            json!({"api":{"at":1234,"requestsPerSec":0.5,"latencyMs":10.0,"errorPct":50.0,"dbMs":0.5}})
        );
    }
    #[tokio::test]
    async fn only_server_errors_count_as_failures() {
        let counters = Counters::default();
        let routes = Router::new()
            .route(
                "/error",
                axum::routing::get(|| async { axum::http::StatusCode::SERVICE_UNAVAILABLE }),
            )
            .layer(middleware::from_fn_with_state(counters.clone(), measure));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let task = tokio::spawn(async move { axum::serve(listener, routes).await.unwrap() });
        let client = reqwest::Client::builder().no_proxy().build().unwrap();
        for path in ["missing", "error"] {
            client
                .get(format!("http://{addr}/{path}"))
                .send()
                .await
                .unwrap();
        }
        task.abort();
        let stats = counters.lock().await;
        assert_eq!((stats.completed, stats.failures), (2, 1));
    }
}
