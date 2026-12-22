use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::PgPool;
use std::{env, sync::Arc};
use tokio::sync::Mutex;
use uuid::Uuid;

mod auth;
mod billing;
mod events;
mod games;
mod migration_history;
mod ops_metrics;
mod party;
mod reservations;
mod social;
mod studio;
mod voice;
use auth::Player;
type App = Arc<Platform>;
struct Platform {
    db: PgPool,
    origin: String,
    jwks: reqwest::Url,
    keys: Mutex<auth::Keys>,
    http: reqwest::Client,
    waiting: Mutex<social::Queue>,
    voice: Mutex<voice::Hub>,
    writes: Mutex<auth::Writes>,
    streams: events::Streams,
}
type Error = StatusCode;
type Response = Result<Json<Value>, Error>;
fn db(e: sqlx::Error) -> Error {
    if e.as_database_error()
        .is_some_and(|e| e.is_unique_violation())
    {
        return StatusCode::CONFLICT;
    }
    eprintln!(
        "database operation failed: {:?}",
        e.as_database_error().and_then(|e| e.code())
    );
    StatusCode::INTERNAL_SERVER_ERROR
}
fn checked(s: &str, max: usize) -> Result<(), Error> {
    if s.trim().is_empty() || s.len() > max || s.chars().any(char::is_control) {
        Err(StatusCode::BAD_REQUEST)
    } else {
        Ok(())
    }
}
/// Liveness stays on /healthz. A pool that cannot answer must not receive traffic after a deploy.
async fn ready(State(app): State<App>) -> StatusCode {
    let probe = sqlx::query_scalar::<_, i32>("SELECT 1").fetch_one(&app.db);
    match tokio::time::timeout(std::time::Duration::from_secs(2), probe).await {
        Ok(Ok(_)) => StatusCode::OK,
        _ => StatusCode::SERVICE_UNAVAILABLE,
    }
}
async fn profile(State(app): State<App>, Player(id, _): Player) -> Response {
    let value=sqlx::query_scalar::<_,Value>(r#"SELECT jsonb_build_object(
 'name',name,'code',code,'avatar',avatar,
 'games',(SELECT jsonb_agg(jsonb_build_object('id',g.id,'title',title,
 'playerMode',CASE WHEN $2::jsonb ? g.id THEN 'multiplayer' ELSE 'singleplayer' END,
 'maxPlayers',coalesce($2::jsonb->g.id,'1'::jsonb),'favorite',coalesce(d.favorite,false),
 'revision',coalesce(d.revision,0),'stats',(SELECT jsonb_build_object('played',count(*),'wins',count(*) FILTER(WHERE won),'best',max(score)) FROM results WHERE player=p.id AND game=g.id)) ORDER BY g.id)
 FROM games g LEFT JOIN game_data d ON d.game=g.id AND d.player=p.id
 WHERE g.id <> 'toypanic' OR $2::jsonb ? g.id),
 'credits',available_credits(p.id),'studioApi',1,
 'plan',coalesce((SELECT plan FROM subscriptions WHERE player=p.id AND expires>now()),'Free')
 ) FROM profiles p WHERE id=$1"#).bind(id).bind(games::room_limits()).fetch_one(&app.db).await.map_err(db)?;
    Ok(Json(value))
}
#[derive(Deserialize)]
struct Change {
    name: String,
    avatar: String,
}
async fn change(State(app): State<App>, Player(id, _): Player, Json(c): Json<Change>) -> Response {
    checked(&c.name, 48)?;
    if !matches!(c.avatar.as_str(), "violet" | "mint" | "lime") {
        return Err(StatusCode::BAD_REQUEST);
    }
    sqlx::query("UPDATE profiles SET name=$2,avatar=$3 WHERE id=$1")
        .bind(id)
        .bind(c.name.trim())
        .bind(c.avatar)
        .execute(&app.db)
        .await
        .map_err(db)?;
    Ok(Json(json!({"ok":true})))
}
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let migrate = env::args().nth(1).as_deref() == Some("migrate");
    if migrate || env::var("MIGRATIONS").as_deref() != Ok("separate") {
        let pool = PgPool::connect(&env::var("DATABASE_URL")?).await?;
        // An older release must start again after a rollback. Migrations therefore only add to the schema.
        // Remove or rename columns one release after the last code that uses them.
        let mut migrations = sqlx::migrate!();
        migration_history::select_applied(&pool, &mut migrations).await?;
        migrations.set_ignore_missing(true);
        migrations.run(&pool).await?;
        pool.close().await;
    }
    if migrate {
        return Ok(());
    }
    let render = env::var("RENDER").as_deref() == Ok("true");
    let (host, port, auth) = if render {
        let port = env::var("PORT")
            .unwrap_or_else(|_| "10000".into())
            .parse::<u16>()?;
        if port == 0 {
            return Err("Invalid PORT".into());
        }
        ("0.0.0.0", port, env::var("AUTH_INTERNAL_URL")?)
    } else {
        ("127.0.0.1", 5191, "http://127.0.0.1:5190".to_owned())
    };
    let jwks = reqwest::Url::parse(&auth)?.join("/api/auth/jwks")?;
    let pool = PgPool::connect(&env::var("DATABASE_URL")?).await?;
    let app = Arc::new(Platform {
        db: pool,
        origin: env::var("HOPRIFT_ORIGIN")?,
        jwks,
        keys: Mutex::default(),
        http: reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(4))
            .build()?,
        waiting: Mutex::default(),
        voice: Mutex::default(),
        writes: Mutex::default(),
        streams: events::Streams::default(),
    });
    let cleanup = app.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(5)).await;
            cleanup.voice.lock().await.prune();
            cleanup.writes.lock().await.prune();
            cleanup.streams.prune();
        }
    });
    tokio::spawn(events::listen(app.clone()));
    let routes = Router::new()
        .route("/api/party/voice", post(voice::signal))
        .route("/healthz", get(|| async { "ok" }))
        .route("/readyz", get(ready))
        .route("/api/me", get(profile).put(change))
        .route("/api/games/{game}", get(games::read).put(games::save))
        .route("/api/games/{game}/favorite", post(games::favorite))
        .route("/api/games/{game}/leaderboard", get(games::leaders))
        .route("/api/games/{game}/launch", post(games::launch))
        .route("/api/party/events", get(events::stream))
        .route("/api/party", get(party::state).post(party::update))
        .route("/api/friends/search", get(party::search))
        .route("/api/friends", get(social::list).post(social::friend))
        .route("/api/queue/{game}", get(social::queue))
        .route("/internal/games/{game}/redeem", post(games::redeem))
        .route(
            "/internal/games/{game}/progress",
            get(games::server_read).put(games::server_save),
        )
        .route("/internal/games/{game}/result", post(games::result))
        .route("/internal/billing", post(billing::update))
        .route("/internal/billing/reservations", post(reservations::change))
        .layer(DefaultBodyLimit::max(128 * 1024))
        .merge(studio::routes())
        .with_state(app.clone());
    let routes = ops_metrics::attach(routes, app.db.clone());
    let listener = tokio::net::TcpListener::bind((host, port)).await?;
    println!("Hoprift API ready on {host}:{port}");
    axum::serve(listener, routes).await?;
    Ok(())
}
