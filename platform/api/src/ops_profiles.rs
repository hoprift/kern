use crate::{App, Error, db};
use serde_json::Value;

pub async fn export(app: &App, after: &str, limit: i64) -> Result<Vec<Value>, Error> {
    sqlx::query_scalar(include_str!("ops_profiles.sql"))
        .bind(after)
        .bind(limit.clamp(0, 500))
        .fetch_all(&app.db)
        .await
        .map_err(db)
}
