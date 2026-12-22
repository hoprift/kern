//! Party state as server-sent events: one snapshot, then numbered changes.
//! A lost connection starts again with a snapshot, so nothing has to be replayed.
use super::*;
use axum::response::sse::{Event, KeepAlive, Sse};
use futures_util::{Stream, stream};
use sqlx::postgres::PgListener;
use std::{collections::HashMap, convert::Infallible, time::Duration};
use tokio::{
    sync::watch,
    time::{Instant, Interval, interval_at},
};

/// Browsers share one stream between their tabs. The limit covers several devices.
const STREAMS_PER_PLAYER: usize = 6;
/// Presence and the expiry of recent launches change without a write.
const REFRESH: Duration = Duration::from_secs(30);

#[derive(Default)]
pub struct Streams(std::sync::Mutex<HashMap<String, watch::Sender<()>>>);
impl Streams {
    fn open(&self, player: &str) -> Option<watch::Receiver<()>> {
        let mut streams = self.0.lock().unwrap();
        let sender = streams
            .entry(player.to_owned())
            .or_insert_with(|| watch::channel(()).0);
        (sender.receiver_count() < STREAMS_PER_PLAYER).then(|| sender.subscribe())
    }
    fn wake(&self, player: &str) {
        if let Some(sender) = self.0.lock().unwrap().get(player) {
            sender.send_replace(());
        }
    }
    fn wake_all(&self) {
        for sender in self.0.lock().unwrap().values() {
            sender.send_replace(());
        }
    }
    pub fn prune(&self) {
        self.0
            .lock()
            .unwrap()
            .retain(|_, sender| sender.receiver_count() > 0);
    }
}

/// Forwards PostgreSQL notifications for as long as the process runs.
pub async fn listen(app: App) {
    loop {
        let result = async {
            let mut listener = PgListener::connect_with(&app.db).await?;
            listener.listen("social").await?;
            // Changes during the gap are unknown. Every stream compares its state once.
            app.streams.wake_all();
            while let Some(notice) = listener.try_recv().await? {
                app.streams.wake(notice.payload());
            }
            Ok::<_, sqlx::Error>(())
        };
        if let Err(error) = result.await {
            eprintln!("social events interrupted: {error}");
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

/// The parts of the state that differ. Messages only grow, so new ones are appended.
fn changes(before: &Value, after: &Value) -> Option<Value> {
    let mut patch = serde_json::Map::new();
    for key in ["blocked", "invites"] {
        if before[key] != after[key] {
            patch.insert(key.into(), after[key].clone());
        }
    }
    match (before["party"].as_object(), after["party"].as_object()) {
        (Some(old), Some(new)) if old.get("id") == new.get("id") => {
            let mut party: serde_json::Map<_, _> = new
                .iter()
                .filter(|(key, value)| key.as_str() != "messages" && old.get(*key) != Some(*value))
                .map(|(key, value)| (key.clone(), value.clone()))
                .collect();
            let id = |message: &Value| message["id"].as_i64();
            let empty = Vec::new();
            let known = old["messages"].as_array().unwrap_or(&empty);
            let latest = known.iter().filter_map(id).max();
            let added: Vec<_> = new["messages"]
                .as_array()
                .unwrap_or(&empty)
                .iter()
                .filter(|message| id(message) > latest)
                .cloned()
                .collect();
            if !added.is_empty() {
                party.insert("added".into(), json!(added));
            }
            if !party.is_empty() {
                patch.insert("party".into(), json!(party));
            }
        }
        (None, None) => {}
        _ => {
            patch.insert("party".into(), Value::Null);
            if !after["party"].is_null() {
                patch.insert("party".into(), after["party"].clone());
            }
        }
    }
    (!patch.is_empty()).then(|| patch.into())
}

struct Connection {
    app: App,
    player: Player,
    changed: watch::Receiver<()>,
    refresh: Interval,
    last: Option<Value>,
    sequence: u64,
}
impl Connection {
    /// The next event, or None when the login ended or the database is unavailable.
    async fn next(&mut self) -> Option<Event> {
        let Player(id, session) = &self.player;
        loop {
            if self.last.is_some() {
                tokio::select! {
                    changed = self.changed.changed() => changed.ok()?,
                    _ = self.refresh.tick() => {
                        if !auth::session_active(&self.app, session).await.ok()? {
                            return None;
                        }
                    }
                }
            }
            self.changed.mark_unchanged();
            let state = party::snapshot(&self.app, id).await.ok()?;
            let (name, data) = match &self.last {
                None => ("snapshot", state.clone()),
                Some(last) => match changes(last, &state) {
                    Some(patch) => ("change", patch),
                    None => continue,
                },
            };
            self.last = Some(state);
            self.sequence += 1;
            return Some(
                Event::default()
                    .event(name)
                    .id(self.sequence.to_string())
                    .data(data.to_string()),
            );
        }
    }
}

pub async fn stream(
    State(app): State<App>,
    player: Player,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, Error> {
    let changed = app
        .streams
        .open(&player.0)
        .ok_or(StatusCode::TOO_MANY_REQUESTS)?;
    let connection = Connection {
        app,
        player,
        changed,
        refresh: interval_at(Instant::now() + REFRESH, REFRESH),
        last: None,
        sequence: 0,
    };
    let events = stream::unfold(connection, |mut connection| async {
        let event = connection.next().await?;
        Some((Ok(event), connection))
    });
    Ok(Sse::new(events).keep_alive(KeepAlive::new().interval(Duration::from_secs(15))))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_differences_are_sent() {
        let party =
            json!({"id":"p","leader":"a","game":null,"members":[1],"messages":[{"id":1},{"id":2}]});
        let state = json!({"blocked":[],"invites":[],"party":party});
        assert_eq!(changes(&state, &state), None);

        let mut next = state.clone();
        next["party"]["game"] = json!("apex");
        // The server keeps 50 messages. Dropped old ones need no event.
        next["party"]["messages"] = json!([{"id":2},{"id":3}]);
        assert_eq!(
            changes(&state, &next),
            Some(json!({"party":{"game":"apex","added":[{"id":3}]}}))
        );
        next["party"]["id"] = json!("other");
        assert_eq!(changes(&state, &next).unwrap()["party"], next["party"]);
        next["party"] = Value::Null;
        next["invites"] = json!([{"id":"p"}]);
        assert_eq!(
            changes(&state, &next),
            Some(json!({"party":null,"invites":[{"id":"p"}]}))
        );
    }
    #[test]
    fn streams_are_limited_and_forgotten() {
        let streams = Streams::default();
        let open: Vec<_> = (0..STREAMS_PER_PLAYER)
            .map(|_| streams.open("a").unwrap())
            .collect();
        assert!(streams.open("a").is_none());
        let other = streams.open("b").unwrap();
        streams.wake("a");
        assert!(open.iter().all(|stream| stream.has_changed().unwrap()));
        assert!(!other.has_changed().unwrap());
        drop(open);
        streams.prune();
        assert_eq!(streams.0.lock().unwrap().len(), 1);
        assert!(streams.open("a").is_some());
    }
}
