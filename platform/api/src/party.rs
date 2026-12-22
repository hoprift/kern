use super::*;
use axum::extract::Query;

#[derive(Deserialize)]
pub struct Search {
    q: String,
}

pub async fn search(
    State(app): State<App>,
    Player(id, _): Player,
    Query(input): Query<Search>,
) -> Response {
    let q = input.q.trim();
    checked(q, 48)?;
    if q.chars().count() < 2 {
        return Err(StatusCode::BAD_REQUEST);
    }
    let rows=sqlx::query_scalar::<_,Value>("SELECT jsonb_build_object('name',name,'code',code) FROM profiles WHERE id<>$1 AND NOT EXISTS(SELECT FROM blocked_pairs WHERE player=$1 AND other=profiles.id) AND starts_with(lower(name),lower($2)) ORDER BY lower(name),code LIMIT 12")
        .bind(id).bind(q).fetch_all(&app.db).await.map_err(db)?;
    Ok(Json(json!(rows)))
}

pub async fn state(State(app): State<App>, Player(id, _): Player) -> Response {
    Ok(Json(snapshot(&app, &id).await?))
}
/// Everything the social panel shows about the party. Asking for it also keeps the player online.
pub async fn snapshot(app: &App, id: &str) -> Result<Value, Error> {
    sqlx::query("UPDATE profiles SET seen_at=now() WHERE id=$1 AND (seen_at IS NULL OR seen_at<now()-interval '15 seconds')")
        .bind(id).execute(&app.db).await.map_err(db)?;
    let mut snapshot=sqlx::query_scalar::<_,Value>(r#"
    WITH visible AS (
      SELECT p.*, coalesce(($2::jsonb->>p.game)::int,0) AS capacity,
        (SELECT count(*) FROM party_members WHERE party=p.id) AS members
      FROM parties p WHERE p.expires>now() AND
        (p.id IN (SELECT party FROM party_members WHERE player=$1)
         OR p.id IN (SELECT party FROM party_invites WHERE player=$1))
    )
    SELECT jsonb_build_object(
      'blocked',coalesce((SELECT jsonb_agg(jsonb_build_object('name',name,'code',code) ORDER BY name)
        FROM player_blocks JOIN profiles ON id=target WHERE owner=$1),'[]'),
      'invites',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',u.name))
        FROM party_invites i JOIN visible p ON p.id=i.party AND (p.game IS NULL OR p.capacity>p.members) JOIN profiles u ON u.id=p.leader
        WHERE i.player=$1 AND p.expires>now() AND NOT EXISTS(SELECT FROM blocked_pairs b JOIN party_members m ON m.player=b.other WHERE b.player=$1 AND m.party=p.id)),'[]'),
      'party',(SELECT jsonb_build_object('id',p.id,'leader',u.code,'game',CASE WHEN p.capacity>=p.members THEN p.game END,'room',CASE WHEN p.capacity>=p.members THEN p.room END,'launch',CASE WHEN p.capacity>=p.members THEN p.launch END,'lobby',p.lobby_at>now()-interval '2 minutes' AND me.joined<=p.lobby_at,'recent',(p.capacity>=p.members) AND p.started_at>now()-interval '2 minutes',
        'members',(SELECT jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,
          'joinFailed',coalesce(m.failed_launch=p.launch,false),'online',a.seen_at>now()-interval '90 seconds') ORDER BY m.joined)
          FROM party_members m JOIN profiles a ON a.id=m.player WHERE m.party=p.id),
        'messages',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',a.name,'code',a.code,'body',c.body) ORDER BY c.id)
          FROM party_messages c JOIN profiles a ON a.id=c.player WHERE c.party=p.id AND c.sent>=me.joined),'[]'))
        FROM party_members me JOIN visible p ON p.id=me.party JOIN profiles u ON u.id=p.leader
        WHERE me.player=$1 AND p.expires>now()))
    "#).bind(id).bind(games::room_limits()).fetch_one(&app.db).await.map_err(db)?;
    if let Some(party) = snapshot["party"].as_object_mut() {
        let enabled = games::proximity_voice(party.get("game").and_then(Value::as_str));
        party.insert("proximityVoice".into(), json!(enabled));
    }
    Ok(snapshot)
}

#[derive(Deserialize)]
pub struct Command {
    action: String,
    party: Option<String>,
    value: Option<String>,
    launch: Option<String>,
}

pub async fn update(
    State(app): State<App>,
    Player(id, _): Player,
    Json(input): Json<Command>,
) -> Response {
    let mut tx = app.db.begin().await.map_err(db)?;
    sqlx::query("DELETE FROM parties WHERE expires<=now()")
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    let action = input.action.as_str();
    let value = input.value.as_deref().unwrap_or("").trim();
    let party = if action == "create" {
        sqlx::query_scalar::<_, String>("INSERT INTO parties(leader) VALUES($1) RETURNING id")
            .bind(&id)
            .fetch_one(&mut *tx)
            .await
            .map_err(db)?
    } else {
        input.party.ok_or(StatusCode::BAD_REQUEST)?
    };
    // Serialize membership changes, capacity checks and leadership transfers.
    let (leader, game) = sqlx::query_as::<_, (String, Option<String>)>(
        "SELECT leader,game FROM parties WHERE id=$1 AND expires>now() FOR UPDATE",
    )
    .bind(&party)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?
    .ok_or(StatusCode::NOT_FOUND)?;
    // Check the locked party, including old invitations and shared links.
    let target = match action {
        "game" | "start" | "switch" => Some(value),
        "join" | "invite" | "room" | "joined" | "join_failed" => game.as_deref(),
        _ => None,
    };
    let mut capacity = 6;
    if let Some(game) = target {
        let limit = games::room_limit(game)?;
        capacity = limit;
        let members =
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM party_members WHERE party=$1")
                .bind(&party)
                .fetch_one(&mut *tx)
                .await
                .map_err(db)?;
        if members + i64::from(matches!(action, "invite" | "join")) > limit {
            return Err(StatusCode::CONFLICT);
        }
    }
    match action {
        "decline" => {
            sqlx::query("DELETE FROM party_invites WHERE party=$1 AND player=$2")
                .bind(&party)
                .bind(&id)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
        }
        "create" | "join" => {
            let excluded=sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT FROM party_exclusions WHERE party=$1 AND player=$2) OR EXISTS(SELECT FROM blocked_pairs b JOIN party_members m ON m.player=b.other WHERE m.party=$1 AND b.player=$2)")
                .bind(&party).bind(&id).fetch_one(&mut *tx).await.map_err(db)?;
            if excluded {
                return Err(StatusCode::FORBIDDEN);
            }
            // The unguessable party ID doubles as a shareable invitation.
            let added=sqlx::query("INSERT INTO party_members(party,player) SELECT $1,$2 WHERE (SELECT count(*) FROM party_members WHERE party=$1)<$3")
                .bind(&party).bind(&id).bind(capacity).execute(&mut *tx).await.map_err(db)?;
            if added.rows_affected() == 0 {
                return Err(StatusCode::CONFLICT);
            }
            sqlx::query("DELETE FROM party_invites WHERE player=$1 AND party=$2")
                .bind(&id)
                .bind(&party)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
        }
        _ => {
            let member = sqlx::query_scalar::<_, bool>(
                "SELECT EXISTS(SELECT FROM party_members WHERE player=$1 AND party=$2)",
            )
            .bind(&id)
            .bind(&party)
            .fetch_one(&mut *tx)
            .await
            .map_err(db)?;
            if !member {
                return Err(StatusCode::FORBIDDEN);
            }
            match action {
                "transfer" | "kick" | "block" if leader == id => {
                    let target = sqlx::query_scalar::<_,String>("SELECT player FROM party_members JOIN profiles ON id=player WHERE party=$1 AND code=$2 AND player<>$3")
                        .bind(&party).bind(value).bind(&id).fetch_optional(&mut *tx).await.map_err(db)?.ok_or(StatusCode::BAD_REQUEST)?;
                    if action == "transfer" {
                        sqlx::query("UPDATE parties SET leader=$2 WHERE id=$1")
                            .bind(&party)
                            .bind(target)
                            .execute(&mut *tx)
                            .await
                            .map_err(db)?;
                    } else {
                        if action == "block" {
                            sqlx::query("INSERT INTO player_blocks(owner,target) VALUES($1,$2) ON CONFLICT DO NOTHING")
                                .bind(&id).bind(&target).execute(&mut *tx).await.map_err(db)?;
                            sqlx::query("DELETE FROM friends WHERE (sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)")
                                .bind(&id).bind(&target).execute(&mut *tx).await.map_err(db)?;
                        }
                        sqlx::query("DELETE FROM party_members WHERE party=$1 AND player=$2")
                            .bind(&party)
                            .bind(&target)
                            .execute(&mut *tx)
                            .await
                            .map_err(db)?;
                        sqlx::query("INSERT INTO party_exclusions(party,player) VALUES($1,$2)")
                            .bind(&party)
                            .bind(&target)
                            .execute(&mut *tx)
                            .await
                            .map_err(db)?;
                    }
                }
                "lobby" if leader == id => {
                    sqlx::query("UPDATE parties SET lobby_at=now(),game=NULL,room=NULL,launch=NULL,started_at=NULL WHERE id=$1")
                        .bind(&party).execute(&mut *tx).await.map_err(db)?;
                }
                "leave" => {
                    sqlx::query("DELETE FROM party_members WHERE player=$1")
                        .bind(&id)
                        .execute(&mut *tx)
                        .await
                        .map_err(db)?;
                    if leader == id {
                        let next=sqlx::query_scalar::<_,String>("SELECT player FROM party_members WHERE party=$1 ORDER BY joined,player LIMIT 1")
                            .bind(&party).fetch_optional(&mut *tx).await.map_err(db)?;
                        if let Some(next) = next {
                            sqlx::query("UPDATE parties SET leader=$2,room=NULL,launch=NULL,started_at=NULL WHERE id=$1")
                                .bind(&party)
                                .bind(next)
                                .execute(&mut *tx)
                                .await
                                .map_err(db)?;
                        } else {
                            sqlx::query("DELETE FROM parties WHERE id=$1")
                                .bind(&party)
                                .execute(&mut *tx)
                                .await
                                .map_err(db)?;
                        }
                    }
                }
                "invite" => {
                    let result=sqlx::query("INSERT INTO party_invites(player,party) SELECT id,$2 FROM profiles WHERE code=$3 AND NOT EXISTS(SELECT FROM party_exclusions WHERE party=$2 AND player=profiles.id) AND NOT EXISTS(SELECT FROM blocked_pairs b JOIN party_members m ON m.player=b.other WHERE b.player=profiles.id AND m.party=$2) AND EXISTS(SELECT FROM friends WHERE accepted AND ((sender=$1 AND recipient=id) OR (recipient=$1 AND sender=id))) AND NOT EXISTS(SELECT FROM party_members WHERE player=id AND party=$2)")
                        .bind(&id).bind(&party).bind(value).execute(&mut *tx).await.map_err(db)?;
                    if result.rows_affected() == 0 {
                        return Err(StatusCode::FORBIDDEN);
                    }
                }
                "chat" => {
                    checked(value, 1200)?;
                    if value.chars().count() > 300 {
                        return Err(StatusCode::BAD_REQUEST);
                    }
                    let sent=sqlx::query("INSERT INTO party_messages(party,player,body) SELECT $1,$2,$3 WHERE NOT EXISTS(SELECT FROM party_messages WHERE party=$1 AND player=$2 AND sent>now()-interval '500 milliseconds')")
                        .bind(&party).bind(&id).bind(value).execute(&mut *tx).await.map_err(db)?;
                    if sent.rows_affected() == 0 {
                        return Err(StatusCode::TOO_MANY_REQUESTS);
                    }
                    sqlx::query("DELETE FROM party_messages WHERE party=$1 AND id IN (SELECT id FROM party_messages WHERE party=$1 ORDER BY id DESC OFFSET 50)")
                        .bind(&party).execute(&mut *tx).await.map_err(db)?;
                }
                "game" if leader == id => {
                    sqlx::query("UPDATE parties SET lobby_at=NULL,game=$2,room=NULL,launch=NULL,started_at=NULL WHERE id=$1")
                        .bind(&party)
                        .bind(value)
                        .execute(&mut *tx)
                        .await
                        .map_err(db)?;
                }
                "start" | "switch" if leader == id => {
                    let started = sqlx::query("UPDATE parties SET game=$2, launch=$3, started_at=now(), lobby_at=NULL, room=NULL WHERE id=$1 AND (game=$2 OR $4)")
                        .bind(&party).bind(value).bind(Uuid::new_v4().simple().to_string()).bind(action == "switch")
                        .execute(&mut *tx).await.map_err(db)?;
                    if started.rows_affected() == 0 {
                        return Err(StatusCode::CONFLICT);
                    }
                }
                "join_failed" | "joined" => {
                    let result = sqlx::query("UPDATE party_members m SET failed_launch=CASE WHEN $4 THEN p.launch END FROM parties p WHERE p.id=$1 AND m.party=p.id AND m.player=$2 AND p.launch=$3")
                        .bind(&party).bind(&id).bind(input.launch).bind(action == "join_failed")
                        .execute(&mut *tx).await.map_err(db)?;
                    if result.rows_affected() == 0 {
                        return Err(StatusCode::CONFLICT);
                    }
                }
                "room" if leader == id => {
                    let result=sqlx::query("UPDATE parties SET room=$2 WHERE id=$1 AND launch IS NOT DISTINCT FROM $3 AND (launch IS NULL OR room IS NULL OR room=$2) AND ((game='apex' AND $2 ~ '^[A-F0-9]{6}:[a-f0-9]{48}$') OR (game='riptide' AND $2 ~ '^[A-Z0-9]{6}$') OR (game='toypanic' AND $2 ~ '^[A-Fa-f0-9]{6}:[A-Fa-f0-9]{32}$') OR (game='castaway' AND $2 ~ '^[A-F0-9]{32}$'))")
                        .bind(&party).bind(value).bind(input.launch).execute(&mut *tx).await.map_err(db)?;
                    if result.rows_affected() == 0 {
                        return Err(StatusCode::BAD_REQUEST);
                    }
                }
                _ => return Err(StatusCode::FORBIDDEN),
            }
        }
    }
    tx.commit().await.map_err(db)?;
    Ok(Json(json!({"ok":true})))
}
