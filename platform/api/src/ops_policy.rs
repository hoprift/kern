use crate::{Error, StatusCode};
use reqwest::{Client, Url, redirect};
use serde::Deserialize;
use std::{env, sync::LazyLock, time::Duration};

const UNAVAILABLE: Error = StatusCode::SERVICE_UNAVAILABLE;

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Policy {
    blocked: bool,
    game_blocked: bool,
    pub restrictions: Vec<String>,
    pub warning_at: Option<i64>,
}

struct Service {
    client: Client,
    endpoint: Url,
    token: String,
}

impl Service {
    fn new(url: &str, token: String) -> Result<Self, Error> {
        let endpoint = Url::parse(url).map_err(|_| UNAVAILABLE)?;
        if token.len() < 32
            || endpoint.query().is_some()
            || endpoint.fragment().is_some()
            || !endpoint.username().is_empty()
            || endpoint.password().is_some()
            || !(endpoint.scheme() == "https"
                || (endpoint.scheme() == "http"
                    && matches!(
                        endpoint.host_str(),
                        Some("localhost" | "127.0.0.1" | "[::1]")
                    )))
        {
            return Err(UNAVAILABLE);
        }
        let client = Client::builder()
            .redirect(redirect::Policy::none())
            .timeout(Duration::from_secs(2))
            .build()
            .map_err(|_| UNAVAILABLE)?;
        Ok(Self {
            client,
            endpoint,
            token,
        })
    }

    async fn decision(&self, player: &str, game: Option<&str>) -> Result<Policy, Error> {
        let mut endpoint = self.endpoint.clone();
        endpoint.query_pairs_mut().append_pair("playerId", player);
        if let Some(game) = game {
            endpoint.query_pairs_mut().append_pair("gameId", game);
        }
        let response = self
            .client
            .get(endpoint)
            .bearer_auth(&self.token)
            .send()
            .await
            .map_err(|_| UNAVAILABLE)?;
        if response.status() != StatusCode::OK {
            return Err(UNAVAILABLE);
        }
        let policy = response.json::<Policy>().await.map_err(|_| UNAVAILABLE)?;
        if policy.blocked {
            return Err(StatusCode::FORBIDDEN);
        }
        Ok(policy)
    }

    async fn filter_catalog(
        &self,
        player: &str,
        games: &mut Vec<serde_json::Value>,
    ) -> Result<(), Error> {
        let mut visible = Vec::with_capacity(games.len());
        for game in games.drain(..) {
            let id = game["id"].as_str().ok_or(UNAVAILABLE)?;
            if !self.decision(player, Some(id)).await?.game_blocked {
                visible.push(game);
            }
        }
        *games = visible;
        Ok(())
    }

    async fn lookup(&self, player: &str, game: Option<&str>) -> Result<Policy, Error> {
        let policy = self.decision(player, game).await?;
        if policy.game_blocked {
            return Err(StatusCode::FORBIDDEN);
        }
        Ok(policy)
    }
}

// Reuse the connection pool, but fetch a fresh decision for each authorization.
static SERVICE: LazyLock<Result<Option<Service>, Error>> =
    LazyLock::new(
        || match (env::var("OPS_POLICY_URL"), env::var("OPS_POLICY_TOKEN")) {
            (Err(env::VarError::NotPresent), Err(env::VarError::NotPresent)) => Ok(None),
            (Ok(url), Ok(token)) => Service::new(&url, token).map(Some),
            _ => Err(UNAVAILABLE),
        },
    );

pub async fn filter_catalog(player: &str, games: &mut Vec<serde_json::Value>) -> Result<(), Error> {
    match &*SERVICE {
        Ok(Some(service)) => service.filter_catalog(player, games).await,
        Ok(None) => Ok(()),
        Err(status) => Err(*status),
    }
}

pub async fn check(player: &str, game: Option<&str>) -> Result<Policy, Error> {
    match &*SERVICE {
        Ok(Some(service)) => service.lookup(player, game).await,
        Ok(None) => Ok(Policy::default()),
        Err(status) => Err(*status),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        Json, Router,
        extract::Query,
        http::HeaderMap,
        response::{IntoResponse, Redirect},
        routing::get,
    };
    use serde_json::json;
    use std::collections::HashMap;

    #[tokio::test]
    async fn policy_checks_the_requested_player_and_game_and_fails_closed() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/policy", listener.local_addr().unwrap());
        let token = "x".repeat(32);
        let service = Service::new(&url, token.clone()).unwrap();
        let route = get(
            move |headers: HeaderMap, Query(params): Query<HashMap<String, String>>| async move {
                assert_eq!(headers["authorization"], format!("Bearer {token}"));
                let player = &params["playerId"];
                let game = params.get("gameId").map(String::as_str);
                match player.as_str() {
                    "redirect" => Redirect::temporary("/policy?playerId=allowed").into_response(),
                    "invalid" => Json(json!({"blocked":false})).into_response(),
                    "error" => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
                    _ => Json(json!({
                        "blocked": player == "blocked",
                        "gameBlocked": game == Some("disabled"),
                        "restrictions": [player],
                        "warningAt": 123
                    }))
                    .into_response(),
                }
            },
        );
        let server = tokio::spawn(async move {
            axum::serve(listener, Router::new().route("/policy", route))
                .await
                .unwrap();
        });
        let policy = service.lookup("a&gameId=disabled", None).await.unwrap();
        assert_eq!(policy.restrictions, ["a&gameId=disabled"]);
        assert_eq!(policy.warning_at, Some(123));
        for (player, game) in [("blocked", None), ("allowed", Some("disabled"))] {
            assert_eq!(
                service.lookup(player, game).await.err(),
                Some(StatusCode::FORBIDDEN)
            );
        }
        for player in ["invalid", "error", "redirect"] {
            assert_eq!(service.lookup(player, None).await.err(), Some(UNAVAILABLE));
        }
        let mut games = vec![json!({"id":"disabled"}), json!({"id":"available"})];
        service.filter_catalog("allowed", &mut games).await.unwrap();
        assert_eq!(games, [json!({"id":"available"})]);
        assert_eq!(
            service.filter_catalog("blocked", &mut games).await,
            Err(StatusCode::FORBIDDEN)
        );
        server.abort();
    }
}
