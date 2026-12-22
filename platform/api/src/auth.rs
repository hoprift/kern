use super::*;
use axum::extract::FromRequestParts;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header, jwk::JwkSet};
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;

pub struct Player(pub String, pub String);

/// Writes per player in the current minute. One API process serves all players, so memory is enough.
#[derive(Default)]
pub struct Writes(std::collections::HashMap<String, (Option<Instant>, u32)>);
const WRITES_PER_MINUTE: u32 = 240;
impl Writes {
    fn allow(&mut self, player: &str, now: Instant) -> bool {
        let (since, count) = self.0.entry(player.to_owned()).or_default();
        if since.is_none_or(|t| now.duration_since(t) >= Duration::from_secs(60)) {
            (*since, *count) = (Some(now), 0);
        }
        *count = count.saturating_add(1);
        *count <= WRITES_PER_MINUTE
    }
    pub fn prune(&mut self) {
        self.0
            .retain(|_, (since, _)| since.is_some_and(|t| t.elapsed() < Duration::from_secs(60)));
    }
}
#[derive(Deserialize)]
struct Claims {
    sub: String,
    sid: String,
}
const DENY: Error = StatusCode::UNAUTHORIZED;

fn bearer(h: &HeaderMap) -> Result<&str, Error> {
    h.get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .ok_or(DENY)
}
pub fn service(h: &HeaderMap, variable: &str) -> Result<(), Error> {
    let secret = env::var(variable).map_err(|_| DENY)?;
    if secret.len() >= 32 && bool::from(secret.as_bytes().ct_eq(bearer(h)?.as_bytes())) {
        Ok(())
    } else {
        Err(DENY)
    }
}
impl FromRequestParts<App> for Player {
    type Rejection = Error;
    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        state: &App,
    ) -> Result<Self, Error> {
        let player = authenticate(state, bearer(&parts.headers)?).await?;
        // Nearby voice alone signals 200 times a minute and has its own checks.
        let limited = !parts.method.is_safe() && parts.uri.path() != "/api/party/voice";
        if limited && !state.writes.lock().await.allow(&player.0, Instant::now()) {
            return Err(StatusCode::TOO_MANY_REQUESTS);
        }
        Ok(player)
    }
}

pub async fn authenticate(app: &App, token: &str) -> Result<Player, Error> {
    let kid = decode_header(token).map_err(|_| DENY)?.kid.ok_or(DENY)?;
    let key = {
        let mut keys = app.keys.lock().await;
        if keys.as_ref().is_none_or(|(time, set)| {
            time.elapsed() > Duration::from_secs(300)
                || (time.elapsed() > Duration::from_secs(5) && set.find(&kid).is_none())
        }) {
            let set = reqwest::Client::new()
                .get(app.jwks.clone())
                .timeout(Duration::from_secs(4))
                .send()
                .await
                .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?
                .json::<JwkSet>()
                .await
                .map_err(|_| DENY)?;
            *keys = Some((Instant::now(), set));
        }
        let jwk = keys.as_ref().and_then(|(_, s)| s.find(&kid)).ok_or(DENY)?;
        DecodingKey::from_jwk(jwk).map_err(|_| DENY)?
    };
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&[&app.origin]);
    validation.set_audience(&["hoprift-api"]);
    validation.set_required_spec_claims(&["sub", "exp", "iss", "aud"]);
    validation.leeway = 3;
    let Claims { sub, sid } = decode::<Claims>(token, &key, &validation)
        .map_err(|_| DENY)?
        .claims;
    let name=sqlx::query_scalar::<_,String>(r#"SELECT u.name FROM "session" s JOIN "user" u ON s."userId"=u.id WHERE s.id=$1 AND u.id=$2 AND s."expiresAt">now()"#)
 .bind(&sid).bind(&sub).fetch_optional(&app.db).await.map_err(db)?.ok_or(DENY)?;
    sqlx::query("INSERT INTO profiles(id,name) VALUES($1,left($2,36)) ON CONFLICT(id) DO NOTHING")
        .bind(&sub)
        .bind(name)
        .execute(&app.db)
        .await
        .map_err(db)?;
    Ok(Player(sub, sid))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn writes_are_limited_per_player_and_minute() {
        let mut writes = Writes::default();
        let start = Instant::now();
        for _ in 0..WRITES_PER_MINUTE {
            assert!(writes.allow("a", start));
        }
        assert!(!writes.allow("a", start + Duration::from_secs(59)));
        assert!(writes.allow("b", start));
        assert!(writes.allow("a", start + Duration::from_secs(60)));
    }
}
