use super::*;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use std::collections::HashMap;
use tokio::{
    sync::oneshot,
    time::{Duration, timeout},
};
pub type Queue = HashMap<String, (String, oneshot::Sender<String>)>;

pub async fn list(State(app): State<App>, Player(id, _): Player) -> Response {
    let friends=sqlx::query_scalar::<_,Value>("SELECT jsonb_build_object('name',name,'code',code,'accepted',accepted,'playing',CASE WHEN accepted AND played_at>now()-interval '75 seconds' THEN playing END,'online',accepted AND seen_at>now()-interval '90 seconds','incoming',recipient=$1)
 FROM friends JOIN profiles ON id=CASE WHEN sender=$1 THEN recipient ELSE sender END WHERE sender=$1 OR recipient=$1 ORDER BY name")
 .bind(id).fetch_all(&app.db).await.map_err(db)?;
    Ok(Json(json!(friends)))
}
#[derive(Deserialize)]
pub struct Action {
    code: String,
    action: String,
}
pub async fn friend(
    State(app): State<App>,
    Player(id, _): Player,
    Json(input): Json<Action>,
) -> Response {
    let other = sqlx::query_scalar::<_, String>("SELECT id FROM profiles WHERE code=$1 AND id<>$2")
        .bind(input.code)
        .bind(&id)
        .fetch_optional(&app.db)
        .await
        .map_err(db)?
        .ok_or(StatusCode::NOT_FOUND)?;
    let q = match input.action.as_str() {
        "unblock" => "DELETE FROM player_blocks WHERE owner=$1 AND target=$2",
        "invite" => {
            "INSERT INTO friends(sender,recipient) SELECT $1,$2 WHERE NOT EXISTS(SELECT FROM blocked_pairs WHERE player=$1 AND other=$2)"
        }
        "accept" => {
            "UPDATE friends SET accepted=true WHERE sender=$2 AND recipient=$1 AND NOT accepted"
        }
        "remove" => {
            "DELETE FROM friends WHERE (sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)"
        }
        _ => return Err(StatusCode::BAD_REQUEST),
    };
    if sqlx::query(q)
        .bind(id)
        .bind(other)
        .execute(&app.db)
        .await
        .map_err(db)?
        .rows_affected()
        == 0
    {
        return Err(StatusCode::NOT_FOUND);
    }
    Ok(Json(json!({"ok":true})))
}
pub async fn queue(
    State(app): State<App>,
    Path(game): Path<String>,
    h: HeaderMap,
    ws: WebSocketUpgrade,
) -> Result<axum::response::Response, Error> {
    games::room_limit(&game)?;
    if h.get("origin").and_then(|v| v.to_str().ok()) != Some(&app.origin) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(ws
        .max_message_size(8192)
        .max_frame_size(8192)
        .on_upgrade(move |socket| pair(app, game, socket)))
}
async fn pair(app: App, game: String, mut socket: WebSocket) {
    let Ok(Some(Ok(Message::Text(token)))) = timeout(Duration::from_secs(5), socket.recv()).await
    else {
        return;
    };
    let Ok(Player(id, _)) = auth::authenticate(&app, &token).await else {
        return;
    };
    if ops_policy::check(&id, Some(&game)).await.is_err() {
        return;
    }
    let (send, recv) = oneshot::channel();
    let mut waiting = app.waiting.lock().await;
    if waiting.get(&game).is_some_and(|(who, _)| who == &id) {
        return;
    }
    if let Some((_, peer)) = waiting.remove(&game) {
        let room = Uuid::new_v4().simple().to_string();
        if peer.send(room.clone()).is_ok() {
            drop(waiting);
            let _ = socket.send(Message::Text(room.into())).await;
            return;
        }
    }
    waiting.insert(game.clone(), (id.clone(), send));
    drop(waiting);
    tokio::select! {
    Ok(room)=recv=>{let _=socket.send(Message::Text(room.into())).await;},
    _=socket.recv()=>{},
    _=tokio::time::sleep(Duration::from_secs(60))=>{}
    }
    let mut waiting = app.waiting.lock().await;
    if waiting.get(&game).is_some_and(|(who, _)| who == &id) {
        waiting.remove(&game);
    }
}
