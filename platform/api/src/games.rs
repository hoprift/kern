use super::*;
use sha2::{Digest, Sha256};
fn registration(game: &str) -> Result<(&'static str, &'static str), Error> {
    match game {
        "apex" => Ok(("APEX_KEY", "APEX_ORIGIN")),
        "riptide" => Ok(("RIPTIDE_KEY", "RIPTIDE_ORIGIN")),
        "toypanic" => Ok(("TOYPANIC_KEY", "TOYPANIC_ORIGIN")),
        "castaway" => Ok(("CASTAWAY_KEY", "CASTAWAY_ORIGIN")),
        _ => Err(StatusCode::NOT_FOUND),
    }
}

// Explicit game opt-in, independent of multiplayer capacity and normal party voice.
const PROXIMITY_VOICE_GAMES: &[&str] = &["castaway", "toypanic"];

pub fn proximity_voice(game: Option<&str>) -> bool {
    game.is_some_and(|id| PROXIMITY_VOICE_GAMES.contains(&id))
}

#[test]
fn proximity_requires_explicit_game_opt_in() {
    assert!(proximity_voice(Some("castaway")));
    assert!(proximity_voice(Some("toypanic")));
    for game in [None, Some("apex"), Some("riptide"), Some("new-game")] {
        assert!(!proximity_voice(game));
    }
}

// Separate from service credentials. Only reviewed room runtimes may match players.
pub fn room_limits() -> Value {
    let mut limits = json!({"apex":6,"riptide":4});
    // Allow Castaway rooms on the local and production origins.
    if matches!(
        env::var("CASTAWAY_ORIGIN").as_deref(),
        Ok("http://127.0.0.1:5195") | Ok("https://castaway.hoprift.com")
    ) && env::var("CASTAWAY_KEY").is_ok_and(|key| key.len() >= 32)
    {
        limits["castaway"] = json!(6);
    }
    if let Some(capacity) = toy_capacity(
        env::var("TOYPANIC_ORIGIN").ok().as_deref(),
        env::var("TOYPANIC_KEY").ok().as_deref(),
    ) {
        limits["toypanic"] = json!(capacity);
    }
    limits
}

fn toy_capacity(origin: Option<&str>, key: Option<&str>) -> Option<i64> {
    (origin == Some("http://127.0.0.1:5196") && key.is_some_and(|k| k.len() >= 32)).then_some(9)
}

pub fn room_limit(game: &str) -> Result<i64, Error> {
    game_key(game)?;
    room_limits()[game]
        .as_i64()
        .filter(|n| *n > 1)
        .ok_or(StatusCode::FORBIDDEN)
}

pub fn game_key(game: &str) -> Result<&'static str, Error> {
    Ok(registration(game)?.0)
}

pub async fn read(
    State(app): State<App>,
    Path(game): Path<String>,
    Player(id, _): Player,
) -> Response {
    game_key(&game)?;
    let data=sqlx::query_scalar::<_,Value>("SELECT jsonb_build_object('settings',p.game_settings,'state',coalesce(d.state,'{}'),'revision',coalesce(d.revision,0),
 'stats',(SELECT jsonb_build_object('played',count(*),'wins',count(*) FILTER(WHERE won),'best',max(score)) FROM results WHERE player=$1 AND game=$2),
 'inventory',ARRAY(SELECT item FROM rewards WHERE player=$1 AND game=$2 AND kind='inventory'),
 'achievements',ARRAY(SELECT item FROM rewards WHERE player=$1 AND game=$2 AND kind='achievement'))
 FROM profiles p LEFT JOIN game_data d ON d.player=p.id AND d.game=$2 WHERE p.id=$1")
 .bind(id).bind(game).fetch_one(&app.db).await.map_err(db)?;
    Ok(Json(data))
}
#[derive(Deserialize)]
pub struct Save {
    revision: i64,
    owner: Option<String>,
    settings: Option<Value>,
    state: Value,
}
pub async fn save(
    State(app): State<App>,
    Path(game): Path<String>,
    Player(id, _): Player,
    Json(input): Json<Save>,
) -> Response {
    game_key(&game)?;
    if !input.state.is_object() {
        return Err(StatusCode::BAD_REQUEST);
    }
    let mut tx = app.db.begin().await.map_err(db)?;
    sqlx::query("INSERT INTO game_data(player,game) VALUES($1,$2) ON CONFLICT DO NOTHING")
        .bind(&id)
        .bind(&game)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    // Merge only edited preferences. Concurrent games own independent save revisions.
    if let Some(settings) = input.settings {
        let patch = settings.as_object().ok_or(StatusCode::BAD_REQUEST)?;
        for (key, value) in patch {
            let valid = match key.as_str() {
                "graphics" => matches!(value.as_str(), Some("low" | "medium" | "high" | "ultra")),
                "cap" | "targetFps" => matches!(
                    value.as_u64(),
                    Some(0 | 30 | 45 | 60 | 90 | 120 | 144 | 165 | 240)
                ),
                "showFps" | "muted" => value.is_boolean(),
                "hud" => matches!(value.as_u64(), Some(65..=150)),
                "music" | "master" | "effects" | "world" => {
                    matches!(value.as_f64(), Some(v) if (0.0..=100.0).contains(&v))
                }
                "language" => matches!(value.as_str(), Some("de" | "en")),
                _ => false,
            };
            if !valid {
                return Err(StatusCode::BAD_REQUEST);
            }
        }
        sqlx::query("UPDATE profiles SET game_settings=game_settings || $2 WHERE id=$1")
            .bind(&id)
            .bind(settings)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
    }
    let revision=sqlx::query_scalar::<_,i64>("UPDATE game_data SET revision=revision+1,state=$4 WHERE player=$1 AND game=$2 AND revision=$3 RETURNING revision")
 .bind(id).bind(game).bind(input.revision).bind(input.state).fetch_optional(&mut *tx).await.map_err(db)?.ok_or(StatusCode::CONFLICT)?;
    tx.commit().await.map_err(db)?;
    Ok(Json(json!({"revision":revision})))
}
pub async fn favorite(
    State(app): State<App>,
    Path(game): Path<String>,
    Player(id, _): Player,
    Json(on): Json<bool>,
) -> Response {
    game_key(&game)?;
    sqlx::query("INSERT INTO game_data(player,game,favorite) VALUES($1,$2,$3) ON CONFLICT(player,game) DO UPDATE SET favorite=$3").bind(id).bind(game).bind(on).execute(&app.db).await.map_err(db)?;
    Ok(Json(json!(on)))
}
pub async fn leaders(State(app): State<App>, Path(game): Path<String>, _: Player) -> Response {
    game_key(&game)?;
    let list=sqlx::query_scalar::<_,Value>("SELECT jsonb_build_object('name',name,'score',score) FROM (SELECT player,max(score) AS score FROM results WHERE game=$1 GROUP BY player ORDER BY max(score) DESC,player LIMIT 50) best JOIN profiles ON id=player ORDER BY score DESC,player").bind(game).fetch_all(&app.db).await.map_err(db)?;
    Ok(Json(json!(list)))
}
pub async fn launch(
    State(app): State<App>,
    Path(game): Path<String>,
    Player(id, sid): Player,
) -> Response {
    let (_, origin) = registration(&game)?;
    let url = env::var(origin).map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    let ticket = Uuid::new_v4().simple().to_string();
    sqlx::query("DELETE FROM tickets WHERE expires<=now()")
        .execute(&app.db)
        .await
        .map_err(db)?;
    sqlx::query("INSERT INTO tickets(digest,player,sid,game,expires) VALUES($1,$2,$3,$4,now()+interval '60 seconds')")
 .bind(Sha256::digest(&ticket).to_vec()).bind(id).bind(sid).bind(&game).execute(&app.db).await.map_err(db)?;
    Ok(Json(json!({"url":url,"ticket":ticket})))
}
#[derive(Deserialize)]
pub struct Ticket {
    ticket: String,
}
pub async fn redeem(
    State(app): State<App>,
    Path(game): Path<String>,
    headers: HeaderMap,
    Json(input): Json<Ticket>,
) -> Response {
    auth::service(&headers, game_key(&game)?)?;
    let mut tx = app.db.begin().await.map_err(db)?;
    let (player, sid) = sqlx::query_as::<_, (String, String)>(
        r#"
        DELETE FROM tickets t USING "session" s
        WHERE s.id=t.sid AND s."expiresAt">now() AND digest=$1
            AND game=$2 AND expires>now()
        RETURNING player,sid"#,
    )
    .bind(Sha256::digest(input.ticket).to_vec())
    .bind(&game)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?
    .ok_or(StatusCode::UNAUTHORIZED)?;
    let session = Uuid::new_v4().simple().to_string();
    sqlx::query("DELETE FROM game_sessions WHERE expires<=now()")
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    sqlx::query("INSERT INTO game_sessions(digest,sid,game,expires) VALUES($1,$2,$3,now()+interval '2 hours')")
        .bind(Sha256::digest(&session).to_vec()).bind(sid).bind(game)
        .execute(&mut *tx).await.map_err(db)?;
    tx.commit().await.map_err(db)?;
    Ok(Json(json!({"player":player,"session":session})))
}

// Only the game backend can exchange its scoped session for player data.
async fn scoped(app: &App, game: &str, headers: &HeaderMap) -> Result<Player, Error> {
    auth::service(headers, game_key(game)?)?;
    let token = headers
        .get("x-game-session")
        .ok_or(StatusCode::UNAUTHORIZED)?;
    let (id, sid) = sqlx::query_as::<_, (String, String)>(
        r#"
        SELECT s."userId",g.sid FROM game_sessions g JOIN "session" s ON g.sid=s.id
        WHERE g.digest=$1 AND g.game=$2 AND s."expiresAt">now() AND g.expires>now()"#,
    )
    .bind(Sha256::digest(token.as_bytes()).to_vec())
    .bind(game)
    .fetch_optional(&app.db)
    .await
    .map_err(db)?
    .ok_or(StatusCode::UNAUTHORIZED)?;
    sqlx::query("UPDATE profiles SET playing=$2,played_at=now(),seen_at=now() WHERE id=$1 AND (playing IS DISTINCT FROM $2 OR played_at<now()-interval '15 seconds')")
        .bind(&id).bind(game).execute(&app.db).await.map_err(db)?;
    Ok(Player(id, sid))
}

fn save_owner(game: &str, player: &Player) -> String {
    format!(
        "{:x}",
        Sha256::digest(format!("hoprift:{game}:{}", player.0))
    )
}

pub async fn server_read(
    State(app): State<App>,
    Path(game): Path<String>,
    headers: HeaderMap,
) -> Response {
    let player = scoped(&app, &game, &headers).await?;
    let owner = save_owner(&game, &player);
    let Json(mut data) = read(State(app), Path(game), player).await?;
    data["owner"] = json!(owner);
    Ok(Json(data))
}

pub async fn server_save(
    State(app): State<App>,
    Path(game): Path<String>,
    headers: HeaderMap,
    input: Json<Save>,
) -> Response {
    let player = scoped(&app, &game, &headers).await?;
    if let Some(owner) = &input.owner
        && *owner != save_owner(&game, &player)
    {
        return Err(StatusCode::FORBIDDEN);
    }
    save(State(app), Path(game), player, input).await
}
#[derive(Deserialize)]
pub struct ResultEvent {
    player: String,
    match_id: String,
    score: i32,
    won: bool,
    #[serde(default)]
    inventory: Vec<String>,
    #[serde(default)]
    achievements: Vec<String>,
}
pub async fn result(
    State(app): State<App>,
    Path(game): Path<String>,
    headers: HeaderMap,
    Json(e): Json<ResultEvent>,
) -> Response {
    auth::service(&headers, game_key(&game)?)?;
    checked(&e.match_id, 120)?;
    if e.score < 0 || e.inventory.len() + e.achievements.len() > 50 {
        return Err(StatusCode::BAD_REQUEST);
    }
    let mut tx = app.db.begin().await.map_err(db)?;
    sqlx::query("INSERT INTO results(game,match_id,player,score,won) VALUES($1,$2,$3,$4,$5)")
        .bind(&game)
        .bind(e.match_id)
        .bind(&e.player)
        .bind(e.score)
        .bind(e.won)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    for (kind, items) in [("inventory", e.inventory), ("achievement", e.achievements)] {
        for item in items {
            checked(&item, 96)?;
            sqlx::query("INSERT INTO rewards(player,game,kind,item) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING").bind(&e.player).bind(&game).bind(kind).bind(item).execute(&mut *tx).await.map_err(db)?;
        }
    }
    tx.commit().await.map_err(db)?;
    Ok(Json(json!({"ok":true})))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn toy_party_requires_local_gateway_and_credential() {
        let origin = Some("http://127.0.0.1:5196");
        let fixture = "a".repeat(32);
        assert_eq!(toy_capacity(origin, Some(&fixture)), Some(9));
        assert_eq!(toy_capacity(origin, Some("short")), None);
        assert_eq!(toy_capacity(origin, None), None);
        assert_eq!(
            toy_capacity(Some("http://127.0.0.1:4321"), Some(&fixture)),
            None
        );
    }
    #[test]
    fn separate_game_keys() {
        assert_ne!(game_key("apex").unwrap(), game_key("riptide").unwrap());
        assert_eq!(
            registration("castaway").unwrap(),
            ("CASTAWAY_KEY", "CASTAWAY_ORIGIN")
        );
        assert_eq!(
            registration("toypanic").unwrap(),
            ("TOYPANIC_KEY", "TOYPANIC_ORIGIN")
        );
        assert!(game_key("toypanic-dev").is_err());
        assert_eq!(room_limit("apex"), Ok(6));
        assert_eq!(room_limit("riptide"), Ok(4));
        assert_eq!(room_limit("studio"), Err(StatusCode::NOT_FOUND));
        assert!(game_key("castaway-dev").is_err());
        assert!(game_key("billing").is_err());
    }
}
