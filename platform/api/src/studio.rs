use super::*;
use axum::extract::Query;
use sha2::{Digest, Sha256};
use sqlx::{Postgres, Transaction};

mod island;
mod validation;
const MISSING: Error = StatusCode::NOT_FOUND;
const INVALID: Error = StatusCode::BAD_REQUEST;
const CONFLICT: Error = StatusCode::CONFLICT;
type Tx = Transaction<'static, Postgres>;

pub fn routes() -> Router<App> {
    Router::new()
        .route(
            "/api/studio/projects/{id}/islands/{hash}",
            get(island::package),
        )
        .route("/api/studio/projects", get(list).post(create))
        .route(
            "/api/studio/projects/{id}",
            get(read).put(update).delete(remove),
        )
        .route("/api/studio/projects/{id}/duplicate", post(duplicate))
        .route("/api/studio/projects/{id}/versions", get(versions))
        .route("/api/studio/projects/{id}/versions/{version}", get(version))
        .route("/api/studio/projects/{id}/restore", post(restore))
        .route(
            "/api/studio/projects/{id}/versions/{version}/files/{file}",
            get(file),
        )
        .layer(DefaultBodyLimit::max(8 * 1024 * 1024))
}

async fn list(State(app): State<App>, Player(owner, _): Player) -> Response {
    let mut projects = sqlx::query_scalar::<_, Value>(
        "SELECT snapshot FROM studio_projects p
        JOIN studio_versions v ON v.project=p.id AND v.version=p.head
        WHERE player=$1 AND NOT deleted ORDER BY saved DESC,p.id",
    )
    .bind(owner)
    .fetch_all(&app.db)
    .await
    .map_err(db)?;
    for p in &mut projects {
        validation::stored(p)?;
    }
    Ok(Json(json!({"projects":projects})))
}

async fn read(
    State(app): State<App>,
    Player(owner, _): Player,
    Path(id): Path<String>,
) -> Response {
    let mut project = sqlx::query_scalar::<_, Value>(
        "SELECT snapshot FROM studio_projects p
        JOIN studio_versions v ON v.project=p.id AND v.version=p.head
        WHERE player=$1 AND p.id=$2 AND NOT deleted",
    )
    .bind(owner)
    .bind(id)
    .fetch_optional(&app.db)
    .await
    .map_err(db)?
    .ok_or(MISSING)?;
    validation::stored(&mut project)?;
    Ok(Json(json!({"project":project})))
}

async fn history(
    app: &App,
    owner: String,
    id: String,
    n: Option<i64>,
) -> Result<Vec<Value>, Error> {
    let mut rows = sqlx::query_scalar::<_, Value>(
        "SELECT jsonb_build_object('version',version,'saved',saved,'project',snapshot)
        FROM studio_projects p JOIN studio_versions v ON v.project=p.id
        WHERE player=$1 AND p.id=$2 AND NOT deleted AND ($3::bigint IS NULL OR version=$3)
        ORDER BY version DESC",
    )
    .bind(owner)
    .bind(id)
    .bind(n)
    .fetch_all(&app.db)
    .await
    .map_err(db)?;
    if rows.is_empty() {
        return Err(MISSING);
    }
    for row in &mut rows {
        validation::stored(&mut row["project"])?;
    }
    Ok(rows)
}

async fn versions(
    State(app): State<App>,
    Player(owner, _): Player,
    Path(id): Path<String>,
) -> Response {
    Ok(Json(json!({"versions":history(&app,owner,id,None).await?})))
}

async fn version(
    State(app): State<App>,
    Player(owner, _): Player,
    Path((id, n)): Path<(String, i64)>,
) -> Response {
    Ok(Json(
        json!({"version":history(&app,owner,id,Some(n)).await?[0]}),
    ))
}

async fn file(
    State(app): State<App>,
    Player(owner, _): Player,
    Path((id, n, file)): Path<(String, i64, String)>,
) -> Result<([(&'static str, &'static str); 3], Vec<u8>), Error> {
    let bytes = sqlx::query_scalar(
        "SELECT content FROM studio_projects p
        JOIN studio_versions v ON v.project=p.id
        JOIN studio_files f ON f.player=p.player AND f.id=$4
        WHERE p.player=$1 AND p.id=$2 AND NOT deleted AND version=$3
        AND (snapshot->'manifest'->'artifacts') ? f.id",
    )
    .bind(owner)
    .bind(id)
    .bind(n)
    .bind(file)
    .fetch_optional(&app.db)
    .await
    .map_err(db)?
    .ok_or(MISSING)?;
    Ok((
        [
            ("cache-control", "private, no-store"),
            ("content-disposition", "attachment"),
            ("x-content-type-options", "nosniff"),
        ],
        bytes,
    ))
}

#[derive(Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Write {
    request_id: String,
    base_version: Option<i64>,
    project: Option<Value>,
    new_id: Option<String>,
    version: Option<i64>,
}

#[derive(Clone, Copy, serde::Serialize, PartialEq)]
enum Operation {
    Create,
    Update,
    Delete,
    Duplicate,
    Restore,
}

fn authorize_write(
    op: Operation,
    project: Option<&Value>,
    restrictions: &[String],
) -> Result<(), Error> {
    let creates = match op {
        Operation::Create | Operation::Duplicate => true,
        // Even `forma: false` regenerates an island when removing an extra.
        Operation::Update => project.is_some_and(|p| p.get("forma").is_some()),
        Operation::Delete | Operation::Restore => false,
    };
    if creates && restrictions.iter().any(|r| r == "creation") {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(())
}

async fn create(
    State(app): State<App>,
    Player(owner, _): Player,
    Json(w): Json<Write>,
) -> Response {
    let id = w
        .project
        .as_ref()
        .and_then(|p| p["id"].as_str())
        .ok_or(INVALID)?
        .to_owned();
    write(app, owner, id, w, Operation::Create).await
}
async fn update(
    State(app): State<App>,
    Player(owner, _): Player,
    Path(id): Path<String>,
    Json(w): Json<Write>,
) -> Response {
    write(app, owner, id, w, Operation::Update).await
}
async fn remove(
    State(app): State<App>,
    Player(owner, _): Player,
    Path(id): Path<String>,
    Query(w): Query<Write>,
) -> Response {
    write(app, owner, id, w, Operation::Delete).await
}
async fn duplicate(
    State(app): State<App>,
    Player(owner, _): Player,
    Path(id): Path<String>,
    Json(w): Json<Write>,
) -> Response {
    write(app, owner, id, w, Operation::Duplicate).await
}
async fn restore(
    State(app): State<App>,
    Player(owner, _): Player,
    Path(id): Path<String>,
    Json(w): Json<Write>,
) -> Response {
    write(app, owner, id, w, Operation::Restore).await
}

async fn snapshot(tx: &mut Tx, owner: &str, id: &str, n: i64) -> Result<Value, Error> {
    let mut p: Value = sqlx::query_scalar(
        "SELECT snapshot FROM studio_projects p JOIN studio_versions v ON v.project=p.id
        WHERE p.player=$1 AND p.id=$2 AND NOT deleted AND version=$3",
    )
    .bind(owner)
    .bind(id)
    .bind(n)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db)?
    .ok_or(MISSING)?;
    validation::stored(&mut p)?;
    Ok(p)
}

async fn write(app: App, owner: String, id: String, w: Write, op: Operation) -> Response {
    let mut capture = crate::ops_generations::Capture::default();
    let result = write_inner(app, owner, id, w, op, &mut capture).await;
    if let Err(status) = &result {
        capture.failed(*status == INVALID);
    }
    result
}

async fn write_inner(
    app: App,
    owner: String,
    id: String,
    w: Write,
    op: Operation,
    capture: &mut crate::ops_generations::Capture,
) -> Response {
    use Operation::*;
    validation::identifier(&id)?;
    let request = Uuid::parse_str(&w.request_id)
        .map_err(|_| INVALID)?
        .to_string();
    let policy = crate::ops_policy::check(&owner, Some(&id)).await?;
    authorize_write(op, w.project.as_ref(), &policy.restrictions)?;
    let fingerprint =
        Sha256::digest(serde_json::to_vec(&(op, &id, &w)).map_err(|_| INVALID)?).to_vec();
    // Serialize all receipts and head changes for the same owner, including creates.
    let mut tx = reservations::locked(&app, &owner).await?;
    if let Some((hash, target, n)) = sqlx::query_as::<_, (Vec<u8>, String, Option<i64>)>(
        "SELECT fingerprint,project,version FROM studio_requests WHERE player=$1 AND request_id=$2",
    )
    .bind(&owner)
    .bind(&request)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?
    {
        if hash != fingerprint {
            return Err(CONFLICT);
        }
        return match n {
            Some(n) => Ok(Json(
                json!({"project":snapshot(&mut tx,&owner,&target,n).await?}),
            )),
            None => Ok(Json(json!({"ok":true}))),
        };
    }
    let head = if op == Create {
        0
    } else {
        let head = sqlx::query_scalar::<_, i64>(
            "SELECT head FROM studio_projects WHERE player=$1 AND id=$2 AND NOT deleted FOR UPDATE",
        )
        .bind(&owner)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        .ok_or(MISSING)?;
        if head != w.base_version.ok_or(INVALID)? {
            return Err(CONFLICT);
        }
        head
    };
    let target = if op == Duplicate {
        w.new_id.ok_or(INVALID)?
    } else {
        id.clone()
    };
    validation::identifier(&target)?;
    let (version, response) = if op == Delete {
        sqlx::query("UPDATE studio_projects SET deleted=true WHERE id=$1 AND player=$2")
            .bind(&id)
            .bind(&owner)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        sqlx::query("DELETE FROM studio_versions WHERE project=$1")
            .bind(&id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        sqlx::query("DELETE FROM studio_islands WHERE project=$1")
            .bind(&id)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
        (None, json!({"ok":true}))
    } else {
        let saved = sqlx::query_scalar::<_, i64>(
            "SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint",
        )
        .fetch_one(&mut *tx)
        .await
        .map_err(db)?;
        let mut project = match op {
            Create | Update => {
                let mut p = w.project.ok_or(INVALID)?;
                let previous = if op == Update {
                    snapshot(&mut tx, &owner, &id, head).await?
                } else {
                    Value::Null
                };
                capture.start(&previous, &p, saved, &owner, &target, &request);
                validation::player_mode(&mut p, previous.get("playerMode"))?;
                p
            }
            Duplicate => {
                let mut p = snapshot(&mut tx, &owner, &id, head).await?;
                for field in ["chat", "threads", "saves", "save", "progress"] {
                    p.as_object_mut().unwrap().remove(field);
                }
                p["runs"] = json!(0);
                p["best"] = json!(0);
                p["id"] = json!(target);
                p["updated"] = json!(saved);
                p
            }
            Restore => {
                let mut p = snapshot(&mut tx, &owner, &id, w.version.ok_or(INVALID)?).await?;
                let current = snapshot(&mut tx, &owner, &id, head).await?;
                for field in [
                    "chat", "threads", "runs", "best", "saves", "save", "progress",
                ] {
                    p.as_object_mut().unwrap().remove(field);
                    if let Some(value) = current.get(field) {
                        p[field] = value.clone();
                    }
                }
                p["updated"] = json!(saved);
                p
            }
            Delete => unreachable!(),
        };
        let n: i64 = if matches!(op, Create | Duplicate) {
            sqlx::query("INSERT INTO studio_projects(id,player,head) VALUES($1,$2,1)")
                .bind(&target)
                .bind(&owner)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
            1
        } else {
            sqlx::query_scalar(
                "UPDATE studio_projects SET head=head+1 WHERE player=$1 AND id=$2 RETURNING head",
            )
            .bind(&owner)
            .bind(&id)
            .fetch_one(&mut *tx)
            .await
            .map_err(db)?
        };
        if matches!(op, Create | Update) {
            capture.preparing();
            let generated = island::prepare(&mut tx, &owner, &target, head, &mut project).await?;
            capture.prepared();
            validation::project(&mut tx, &owner, &target, &mut project, generated).await?;
        }
        if op == Duplicate
            && matches!(
                project["definition"]["pin"]["world"]["id"].as_str(),
                Some("marea" | "studio")
            )
        {
            let copied=sqlx::query("INSERT INTO studio_islands(project,hash,revision,namespace,archive,checksum,files)
                    SELECT $1,hash,revision,namespace,archive,checksum,files FROM studio_islands WHERE project=$2 AND hash=$3")
                    .bind(&target).bind(&id).bind(project["definition"]["pin"]["manifestHash"].as_str().ok_or(INVALID)?)
                    .execute(&mut *tx).await.map_err(db)?;
            if copied.rows_affected() != 1 {
                return Err(MISSING);
            }
            island::quota(&mut tx, &owner).await?;
        }
        project["version"] = json!(n);
        sqlx::query(
            "INSERT INTO studio_versions(project,version,saved,snapshot) VALUES($1,$2,$3,$4)",
        )
        .bind(&target)
        .bind(n)
        .bind(saved)
        .bind(&project)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
        (Some(n), json!({"project":project}))
    };
    sqlx::query("INSERT INTO studio_requests(player,request_id,fingerprint,project,version) VALUES($1,$2,$3,$4,$5)")
        .bind(&owner).bind(request).bind(fingerprint).bind(&target).bind(version).execute(&mut *tx).await.map_err(db)?;
    tx.commit().await.map_err(db)?;
    if let Some(n) = version {
        capture.committed(n, &response["project"]);
    }
    Ok(Json(response))
}

#[cfg(test)]
mod tests {
    use super::{Operation::*, *};

    #[test]
    fn creation_restriction_covers_copies_and_generation_but_allows_ordinary_saves() {
        let restricted = ["creation".to_owned()];
        let denied = Err(StatusCode::FORBIDDEN);
        for op in [Create, Duplicate] {
            assert_eq!(authorize_write(op, None, &restricted), denied);
            assert_eq!(authorize_write(op, None, &["publishing".into()]), Ok(()));
        }
        for command in [json!({"prompt": "add trees"}), json!(false)] {
            let project = json!({"forma": command});
            assert_eq!(authorize_write(Update, Some(&project), &restricted), denied);
            assert_eq!(authorize_write(Update, Some(&project), &[]), Ok(()));
        }
        for op in [Update, Restore, Delete] {
            assert_eq!(
                authorize_write(op, Some(&json!({"title":"Draft"})), &restricted),
                Ok(())
            );
        }
    }
}
