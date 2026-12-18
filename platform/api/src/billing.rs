use super::*;
#[derive(Deserialize)]
pub struct Entry {
    player: String,
    event: String,
    delta: i32,
    reason: String,
    subscription: Option<Plan>,
}
#[derive(Deserialize)]
struct Plan {
    plan: String,
    expires: i64,
}
pub async fn update(State(app): State<App>, headers: HeaderMap, Json(e): Json<Entry>) -> Response {
    auth::service(&headers, "BILLING_KEY")?;
    checked(&e.event, 128)?;
    checked(&e.reason, 200)?;
    if e.delta == 0 && e.subscription.is_none() {
        return Err(StatusCode::BAD_REQUEST);
    }
    let mut tx = app.db.begin().await.map_err(db)?;
    sqlx::query("SELECT id FROM profiles WHERE id=$1 FOR UPDATE")
        .bind(&e.player)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        .ok_or(StatusCode::NOT_FOUND)?;
    sqlx::query("INSERT INTO ledger(event,player,delta,reason) VALUES($1,$2,$3,$4)")
        .bind(e.event)
        .bind(&e.player)
        .bind(e.delta)
        .bind(e.reason)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    let balance = sqlx::query_scalar::<_, i64>("SELECT sum(delta) FROM ledger WHERE player=$1")
        .bind(&e.player)
        .fetch_one(&mut *tx)
        .await
        .map_err(db)?;
    if balance < 0 {
        return Err(StatusCode::CONFLICT);
    }
    if let Some(plan) = e.subscription {
        checked(&plan.plan, 50)?;
        sqlx::query("INSERT INTO subscriptions(player,plan,expires) VALUES($1,$2,to_timestamp($3)) ON CONFLICT(player) DO UPDATE SET plan=excluded.plan,expires=excluded.expires")
 .bind(e.player).bind(plan.plan).bind(plan.expires as f64).execute(&mut *tx).await.map_err(db)?;
    }
    tx.commit().await.map_err(db)?;
    Ok(Json(json!({"credits":balance})))
}
