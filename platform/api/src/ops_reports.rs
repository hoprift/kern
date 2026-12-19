use crate::{App, Error, Json, Player, Response, State, StatusCode, Uuid, checked, db, ops_export};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Target {
    Game,
    Player,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Submission {
    target_type: Target,
    target_id: String,
    reason: String,
    detail: String,
}

impl Submission {
    fn validate(&self, reporter: &str) -> Result<(), Error> {
        checked(&self.reason, 256)?;
        checked(&self.detail, 4000)?;
        checked(&self.target_id, 160)?;
        if !self
            .target_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._~-".contains(&b))
            || (matches!(self.target_type, Target::Player) && self.target_id == reporter)
        {
            return Err(StatusCode::BAD_REQUEST);
        }
        Ok(())
    }

    fn report(&self, reporter: &str, id: Uuid, at: u64) -> Value {
        json!({
            "id": id.to_string(),
            "at": at,
            "targetType": self.target_type,
            "targetId": self.target_id,
            "reason": self.reason.trim(),
            "evidence": format!("Reporter [{}] · {}", reporter, self.detail.trim()),
        })
    }
}

type Attempts = VecDeque<(Instant, String)>;
static ATTEMPTS: Mutex<Attempts> = Mutex::new(VecDeque::new());

fn admit(attempts: &mut Attempts, reporter: &str, now: Instant) -> Result<(), Error> {
    while attempts
        .front()
        .is_some_and(|(at, _)| now.duration_since(*at) >= Duration::from_secs(60))
    {
        attempts.pop_front();
    }
    if attempts.len() >= 4096 || attempts.iter().filter(|(_, id)| id == reporter).count() >= 5 {
        return Err(StatusCode::TOO_MANY_REQUESTS);
    }
    attempts.push_back((now, reporter.to_owned()));
    Ok(())
}

pub async fn submit(
    State(app): State<App>,
    Player(reporter, _): Player,
    Json(input): Json<Submission>,
) -> Response {
    input.validate(&reporter)?;
    {
        let mut attempts = ATTEMPTS
            .lock()
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        admit(&mut attempts, &reporter, Instant::now())?;
    }
    // Private Studio drafts must not be discoverable through this endpoint.
    let query = match input.target_type {
        Target::Game => "SELECT EXISTS(SELECT 1 FROM games WHERE id=$1)",
        Target::Player => "SELECT EXISTS(SELECT 1 FROM profiles WHERE id=$1)",
    };
    if !sqlx::query_scalar::<_, bool>(query)
        .bind(&input.target_id)
        .fetch_one(&app.db)
        .await
        .map_err(db)?
    {
        return Err(StatusCode::NOT_FOUND);
    }
    let id = Uuid::new_v4();
    let at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        .as_millis() as u64;
    ops_export::send(json!({"reports": [input.report(&reporter, id, at)]})).await?;
    Ok(Json(json!({"id": id.to_string()})))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game() -> Value {
        json!({"targetType":"game","targetId":"orbit","reason":"Inappropriate content","detail":" Spawn area "})
    }

    #[test]
    fn report_uses_authenticated_identity_and_server_metadata() {
        let input: Submission = serde_json::from_value(game()).unwrap();
        input.validate("alice").unwrap();
        let id = Uuid::new_v4();
        assert_eq!(
            input.report("alice", id, 1000),
            json!({
                "id":id.to_string(),"at":1000,"targetType":"game","targetId":"orbit",
                "reason":"Inappropriate content","evidence":"Reporter [alice] · Spawn area"
            })
        );
        for key in [
            "reporterId",
            "reporter",
            "id",
            "status",
            "at",
            "evidence",
            "targetType",
        ] {
            let mut value = game();
            value[key] = json!("spoof");
            assert!(serde_json::from_value::<Submission>(value).is_err());
        }
    }

    #[test]
    fn rejects_invalid_text_ids_and_self_reports() {
        let mut input: Submission = serde_json::from_value(game()).unwrap();
        for (field, invalid) in [
            ("reason", " ".to_owned()),
            ("reason", "a".repeat(257)),
            ("detail", "\n".to_owned()),
            ("detail", "a".repeat(4001)),
            ("targetId", "a/b".to_owned()),
        ] {
            let mut value = game();
            value[field] = json!(invalid);
            let bad: Submission = serde_json::from_value(value).unwrap();
            assert_eq!(bad.validate("alice"), Err(StatusCode::BAD_REQUEST));
        }
        input.target_type = Target::Player;
        input.validate("alice").unwrap();
        assert_eq!(input.validate("orbit"), Err(StatusCode::BAD_REQUEST));
    }

    #[test]
    fn limits_attempts_by_account_until_they_expire() {
        let mut attempts = Attempts::new();
        let now = Instant::now();
        for _ in 0..5 {
            admit(&mut attempts, "alice", now).unwrap();
        }
        admit(&mut attempts, "bob", now).unwrap();
        assert_eq!(
            admit(&mut attempts, "alice", now + Duration::from_secs(59)),
            Err(StatusCode::TOO_MANY_REQUESTS)
        );
        admit(&mut attempts, "alice", now + Duration::from_secs(60)).unwrap();
        assert_eq!(attempts.len(), 1);
    }
}
