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
mod games;
mod ops_export;
mod ops_games;
mod ops_generations;
mod ops_policy;
mod ops_profiles;
mod ops_reports;
mod ops_requests;
mod party;
mod reservations;
mod social;
mod studio;
use auth::Player;
type App = Arc<Platform>;
struct Platform {
    db: PgPool,
    origin: String,
    jwks: reqwest::Url,
    keys: Mutex<Option<(std::time::Instant, jsonwebtoken::jwk::JwkSet)>>,
    waiting: Mutex<social::Queue>,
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
async fn profile(State(app): State<App>, Player(id, _): Player) -> Response {
    let mut value=sqlx::query_scalar::<_,Value>(r#"SELECT jsonb_build_object(
 'name',name,'code',code,'avatar',avatar,
 'games',(SELECT jsonb_agg(jsonb_build_object('id',g.id,'title',title,
 'playerMode',CASE WHEN $2::jsonb ? g.id THEN 'multiplayer' ELSE 'singleplayer' END,
 'maxPlayers',coalesce($2::jsonb->g.id,'1'::jsonb),'favorite',coalesce(d.favorite,false),
 'revision',coalesce(d.revision,0),'stats',(SELECT jsonb_build_object('played',count(*),'wins',count(*) FILTER(WHERE won),'best',max(score)) FROM results WHERE player=p.id AND game=g.id)) ORDER BY g.id)
 FROM games g LEFT JOIN game_data d ON d.game=g.id AND d.player=p.id),
 'credits',available_credits(p.id),'studioApi',1,
 'plan',coalesce((SELECT plan FROM subscriptions WHERE player=p.id AND expires>now()),'Free')
 ) FROM profiles p WHERE id=$1"#).bind(&id).bind(games::room_limits()).fetch_one(&app.db).await.map_err(db)?;
    if let Some(games) = value["games"].as_array_mut() {
        ops_policy::filter_catalog(&id, games).await?;
    }
    if let Some(at) = ops_policy::check(&id, None).await?.warning_at {
        value["moderationWarningAt"] = json!(at);
    }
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
    sqlx::migrate!().run(&pool).await?;
    let app = Arc::new(Platform {
        db: pool,
        origin: env::var("HOPRIFT_ORIGIN")?,
        jwks,
        keys: Mutex::default(),
        waiting: Mutex::default(),
    });
    ops_export::start(&app)?;
    ops_requests::start(app.clone());
    let routes = Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .route("/api/me", get(profile).put(change))
        .route("/api/games/{game}", get(games::read).put(games::save))
        .route("/api/games/{game}/favorite", post(games::favorite))
        .route("/api/games/{game}/leaderboard", get(games::leaders))
        .route("/api/games/{game}/launch", post(games::launch))
        .route("/api/reports", post(ops_reports::submit))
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
        .layer(axum::middleware::from_fn(ops_requests::observe))
        .with_state(app);
    let listener = tokio::net::TcpListener::bind((host, port)).await?;
    println!("Hoprift API ready on {host}:{port}");
    axum::serve(listener, routes).await?;
    Ok(())
}
