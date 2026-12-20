use super::*;

// Return only portable settings. Even a published snapshot can contain private chats and files.
pub(super) async fn games(State(app): State<App>, Player(owner, _): Player) -> Response {
    let games = sqlx::query_scalar::<_, Value>(
        "SELECT jsonb_strip_nulls(jsonb_build_object(
            'mine', CASE WHEN p.player=$1 THEN p.id END,
            'version', p.published_version,
            'title', snapshot->'title', 'mode', snapshot->'mode',
            'difficulty', snapshot->'difficulty', 'theme', snapshot->'theme',
            'playerMode', COALESCE(snapshot->>'playerMode','singleplayer'),
            'seconds', snapshot->'definition'->'seconds'))
        FROM studio_projects p JOIN studio_versions v
          ON v.project=p.id AND v.version=p.published_version
        WHERE NOT p.deleted AND p.published_version IS NOT NULL ORDER BY v.saved DESC, p.id",
    )
    .bind(owner)
    .fetch_all(&app.db)
    .await
    .map_err(db)?;
    Ok(Json(json!({"games":games})))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Visibility {
    base_version: i64,
    published: bool,
}

pub(super) async fn visibility(
    State(app): State<App>,
    Player(owner, _): Player,
    Path(id): Path<String>,
    Json(change): Json<Visibility>,
) -> Response {
    let mut tx = app.db.begin().await.map_err(db)?;
    let head = sqlx::query_scalar::<_, i64>(
        "SELECT head FROM studio_projects WHERE id=$1 AND player=$2 AND NOT deleted FOR UPDATE",
    )
    .bind(&id)
    .bind(&owner)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?
    .ok_or(MISSING)?;
    if change.published {
        if head != change.base_version {
            return Err(CONFLICT);
        }
        let game = snapshot(&mut tx, &owner, &id, head).await?;
        if let Some(def) = game.get("definition") {
            validation::definition(def)?;
        }
        if !game["title"]
            .as_str()
            .is_some_and(|t| !t.trim().is_empty() && t.encode_utf16().count() <= 48)
        {
            return Err(INVALID);
        }
    }
    sqlx::query("UPDATE studio_projects SET published_version=$3 WHERE id=$1 AND player=$2")
        .bind(id)
        .bind(owner)
        .bind(change.published.then_some(head))
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    Ok(Json(json!({"ok":true})))
}
