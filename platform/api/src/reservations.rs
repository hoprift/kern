use super::*;
use sqlx::{Postgres, Transaction};

type Tx = Transaction<'static, Postgres>;

pub(super) async fn locked(app: &App, player: &str) -> Result<Tx, Error> {
    let mut tx = app.db.begin().await.map_err(db)?;
    sqlx::query("SELECT id FROM profiles WHERE id=$1 FOR UPDATE")
        .bind(player)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok(tx)
}

pub(super) async fn balance(tx: &mut Tx, player: &str) -> Result<i64, Error> {
    sqlx::query_scalar("SELECT available_credits($1)")
        .bind(player)
        .fetch_one(&mut **tx)
        .await
        .map_err(db)
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase")]
enum Action {
    Reserve {
        amount: i32,
        #[serde(rename = "expiresAt")]
        expires_at: i64,
    },
    Settle {
        amount: i32,
    },
    Release,
}

#[derive(Deserialize)]
pub struct Request {
    player: String,
    job: String,
    #[serde(flatten)]
    action: Action,
}

pub async fn change(
    State(app): State<App>,
    headers: HeaderMap,
    Json(r): Json<Request>,
) -> Response {
    auth::service(&headers, "BILLING_KEY")?;
    checked(&r.job, 120)?;
    let mut tx = locked(&app, &r.player).await?;
    let existing=sqlx::query_as::<_,(i32,i64,String,Option<i32>,bool)>(
        "SELECT amount,(extract(epoch FROM expires)*1000)::bigint,state,charged,expires>clock_timestamp()
         FROM credit_reservations WHERE player=$1 AND job=$2")
        .bind(&r.player).bind(&r.job).fetch_optional(&mut *tx).await.map_err(db)?;
    let state = match r.action {
        Action::Reserve { amount, expires_at } => {
            if amount <= 0 || !(1..=253402300799999).contains(&expires_at) {
                return Err(StatusCode::BAD_REQUEST);
            }
            if let Some((held, until, state, _, active)) = existing {
                if held != amount || until != expires_at || state != "held" || !active {
                    return Err(StatusCode::CONFLICT);
                }
            } else {
                if balance(&mut tx, &r.player).await? < i64::from(amount) {
                    return Err(StatusCode::CONFLICT);
                }
                let result = sqlx::query(
                    "INSERT INTO credit_reservations(job,player,amount,expires)
                    SELECT $1,$2,$3,deadline FROM (SELECT to_timestamp($4::float8/1000) deadline) t
                    WHERE deadline>clock_timestamp()",
                )
                .bind(&r.job)
                .bind(&r.player)
                .bind(amount)
                .bind(expires_at as f64)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
                if result.rows_affected() == 0 {
                    return Err(StatusCode::CONFLICT);
                }
            }
            "held"
        }
        Action::Release => {
            let (_, _, state, _, _) = existing.ok_or(StatusCode::NOT_FOUND)?;
            if state == "settled" {
                return Err(StatusCode::CONFLICT);
            }
            sqlx::query(
                "UPDATE credit_reservations SET state='released' WHERE job=$1 AND player=$2",
            )
            .bind(&r.job)
            .bind(&r.player)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
            "released"
        }
        Action::Settle { amount } => {
            if amount <= 0 {
                return Err(StatusCode::BAD_REQUEST);
            }
            let (held, _, _, charged, _) = existing.ok_or(StatusCode::NOT_FOUND)?;
            if charged != Some(amount) {
                if amount > held {
                    return Err(StatusCode::CONFLICT);
                }
                let result = sqlx::query(
                    "UPDATE credit_reservations SET state='settled',charged=$3
                    WHERE job=$1 AND player=$2 AND state='held' AND expires>clock_timestamp()",
                )
                .bind(&r.job)
                .bind(&r.player)
                .bind(amount)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
                if result.rows_affected() == 0 {
                    return Err(StatusCode::CONFLICT);
                }
                sqlx::query(
                    "INSERT INTO ledger(event,player,delta,reason) VALUES($1,$2,$3,'Studio job')",
                )
                .bind(format!("job:{}", r.job))
                .bind(&r.player)
                .bind(-amount)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
            }
            "settled"
        }
    };
    let credits = balance(&mut tx, &r.player).await?;
    if credits < 0 {
        return Err(StatusCode::CONFLICT);
    }
    tx.commit().await.map_err(db)?;
    Ok(Json(json!({"state":state,"credits":credits})))
}
