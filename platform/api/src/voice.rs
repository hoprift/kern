use super::*;
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    party: String,
    code: String,
    action: String,
    session: Option<String>,
    #[serde(default)]
    signals: Vec<Signal>,
    #[serde(default)]
    nearby: bool,
    position: Option<Position>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Signal {
    to: String,
    session: String,
    kind: String,
    sdp: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Position {
    launch: String,
    xyz: [f64; 3],
}

fn gain(a: &Seat, b: &Seat) -> f64 {
    if !a.nearby && !b.nearby {
        return 1.0;
    }
    if !a.nearby
        || !b.nearby
        || a.seen.elapsed() > Duration::from_secs(2)
        || b.seen.elapsed() > Duration::from_secs(2)
    {
        return 0.0;
    }
    let (Some(a), Some(b)) = (&a.position, &b.position) else {
        return 0.0;
    };
    if a.launch != b.launch {
        return 0.0;
    }
    let distance = a
        .xyz
        .iter()
        .zip(b.xyz)
        .map(|(x, y)| (x - y).powi(2))
        .sum::<f64>()
        .sqrt();
    ((30.0 - distance) / 25.0).clamp(0.0, 1.0)
}

struct Seat {
    nearby: bool,
    position: Option<Position>,
    session: String,
    joined: i64,
    seen: Instant,
    inbox: HashMap<String, (String, Value)>,
}

#[derive(Default)]
pub struct Hub {
    rooms: HashMap<String, HashMap<String, Seat>>,
}

impl Hub {
    pub fn prune(&mut self) {
        self.rooms.retain(|_, room| {
            room.retain(|_, s| s.seen.elapsed() < Duration::from_secs(15));
            !room.is_empty()
        });
    }
    fn exchange(&mut self, input: Request, members: HashMap<String, i64>) -> Response {
        let me = &input.code;
        let joined = *members.get(me).ok_or(StatusCode::FORBIDDEN)?;
        if !self.rooms.contains_key(&input.party) && self.rooms.len() >= 1024 {
            return Err(StatusCode::SERVICE_UNAVAILABLE);
        }
        if input.action != "join" && !self.rooms.contains_key(&input.party) {
            return Err(StatusCode::GONE);
        }
        let room = self.rooms.entry(input.party).or_default();
        let now = Instant::now();
        if input.action == "join" {
            if room
                .get(me)
                .is_some_and(|s| s.seen.elapsed() < Duration::from_millis(300))
            {
                return Err(StatusCode::TOO_MANY_REQUESTS);
            }
            if !room.contains_key(me) && room.len() >= 12 {
                return Err(StatusCode::TOO_MANY_REQUESTS);
            }
            room.insert(
                me.clone(),
                Seat {
                    nearby: false,
                    position: None,
                    session: Uuid::new_v4().to_string(),
                    joined,
                    seen: now,
                    inbox: HashMap::new(),
                },
            );
        } else {
            let seat = room.get_mut(me).ok_or(StatusCode::GONE)?;
            if seat.seen.elapsed() >= Duration::from_secs(15)
                || seat.joined != joined
                || input.session.as_ref() != Some(&seat.session)
            {
                return Err(StatusCode::GONE);
            }
            if input.action == "leave" {
                room.remove(me);
                return Ok(Json(json!({"left":true})));
            }
            if input.action != "poll" {
                return Err(StatusCode::BAD_REQUEST);
            }
            if seat.seen.elapsed() < Duration::from_millis(200) {
                return Err(StatusCode::TOO_MANY_REQUESTS);
            }
            seat.seen = now;
        }
        let sender = room.get_mut(me).unwrap();
        sender.nearby = input.nearby;
        sender.position = input.position.filter(|_| input.nearby);
        let session = sender.session.clone();
        let visible = |code: &String, s: &Seat| {
            members.get(code) == Some(&s.joined) && s.seen.elapsed() < Duration::from_secs(15)
        };
        for sig in input.signals {
            if &sig.to == me {
                continue;
            }
            if let Some(target) = room.get_mut(&sig.to)
                && visible(&sig.to, target)
                && target.session == sig.session
                && (target.inbox.len() < members.len().saturating_sub(1).max(5)
                    || target.inbox.contains_key(me))
            {
                target.inbox.insert(
                    me.clone(),
                    (
                        session.clone(),
                        json!({"from":me,"kind":sig.kind,"sdp":sig.sdp}),
                    ),
                );
            }
        }
        let inbox = std::mem::take(&mut room.get_mut(me).unwrap().inbox);
        let mut peers = Vec::new();
        for (code, s) in room.iter() {
            if code != me && visible(code, s) {
                let signal = inbox
                    .get(code)
                    .filter(|(id, _)| id == &s.session)
                    .map(|(_, v)| v);
                peers.push(json!({"code":code,"session":s.session,"signal":signal,"gain":gain(&room[me],s),"nearby":s.nearby}));
            }
        }
        Ok(Json(json!({"session":session,"peers":peers})))
    }
}

pub async fn signal(
    State(app): State<App>,
    Player(id, _): Player,
    Json(mut input): Json<Request>,
) -> Response {
    checked(&input.party, 64)?;
    checked(&input.code, 64)?;
    if input.signals.len() > 8
        || input.signals.iter().any(|s| {
            s.sdp.len() > 12288
                || !s.sdp.starts_with("v=0")
                || !matches!(s.kind.as_str(), "offer" | "answer")
                || !s
                    .sdp
                    .lines()
                    .filter(|l| l.starts_with("m="))
                    .map(|l| l.starts_with("m=audio "))
                    .eq([true])
        })
    {
        return Err(StatusCode::BAD_REQUEST);
    }
    // Bind both endpoints to current membership, including re-joins and blocks in either direction.
    let rows = sqlx::query_as::<_, (String, i64, Option<String>, Option<String>)>(
        r#"
        SELECT profile.code,(extract(epoch from m.joined)*1000000)::bigint, CASE WHEN p.room IS NOT NULL THEN p.launch END, p.game
        FROM parties p JOIN party_members me ON me.party=p.id
        JOIN profiles owner_profile ON owner_profile.id=me.player
        JOIN party_members m ON m.party=p.id JOIN profiles profile ON profile.id=m.player
        WHERE p.id=$1 AND p.expires>now() AND me.player=$2 AND owner_profile.code=$3
        AND NOT EXISTS(SELECT FROM blocked_pairs WHERE player=me.player AND other=m.player)
    "#,
    )
    .bind(&input.party)
    .bind(id)
    .bind(&input.code)
    .fetch_all(&app.db)
    .await
    .map_err(db)?;
    if input.signals.len() > 5
        && !rows
            .first()
            .is_some_and(|r| r.3.as_deref() == Some("toypanic"))
    {
        return Err(StatusCode::BAD_REQUEST);
    }
    // Never trust a game ID or proximity flag supplied by a client.
    if input.action != "leave"
        && (input.nearby || input.position.is_some())
        && !rows
            .first()
            .is_some_and(|r| r.2.is_some() && games::proximity_voice(r.3.as_deref()))
    {
        return Err(StatusCode::FORBIDDEN);
    }
    input.position = input.position.filter(|p| {
        rows.first().and_then(|r| r.2.as_ref()) == Some(&p.launch)
            && p.xyz
                .iter()
                .all(|n| n.is_finite() && n.abs() <= 1_000_000.0)
    });
    let ice = (input.action == "join").then(ice_config).transpose()?;
    let Json(mut response) = app.voice.lock().await.exchange(
        input,
        rows.into_iter()
            .map(|(code, joined, _, _)| (code, joined))
            .collect(),
    )?;
    if let Some((servers, relay_only)) = ice {
        response["iceServers"] = servers;
        response["relayOnly"] = json!(relay_only);
    }
    Ok(Json(response))
}

// TURN REST credentials are scoped to a short lifetime. Never return the shared secret.
fn ice_config() -> Result<(Value, bool), StatusCode> {
    use base64::{Engine, engine::general_purpose::STANDARD};
    use hmac::{Hmac, Mac};
    use std::time::{SystemTime, UNIX_EPOCH};
    let unavailable = StatusCode::SERVICE_UNAVAILABLE;
    let mut servers = Vec::new();
    if let Ok(url) = env::var("VOICE_STUN_URL") {
        if !url.starts_with("stun:") {
            return Err(unavailable);
        }
        servers.push(json!({"urls":url}));
    }
    let relay_only = env::var("VOICE_RELAY_ONLY").as_deref() == Ok("true");
    if let Ok(url) = env::var("VOICE_TURN_URL") {
        let key = env::var("VOICE_TURN_SECRET").map_err(|_| unavailable)?;
        if key.len() < 32 || !(url.starts_with("turn:") || url.starts_with("turns:")) {
            return Err(unavailable);
        }
        let expiry = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| unavailable)?
            .as_secs()
            + 3600;
        let username = format!("{}:{}", expiry, Uuid::new_v4());
        let mut mac =
            Hmac::<sha1::Sha1>::new_from_slice(key.as_bytes()).map_err(|_| unavailable)?;
        mac.update(username.as_bytes());
        let credential = STANDARD.encode(mac.finalize().into_bytes());
        servers.push(json!({"urls":url,"username":username,"credential":credential}));
        if let Ok(tls) = env::var("VOICE_TURNS_URL") {
            if !tls.starts_with("turns:") {
                return Err(unavailable);
            }
            servers.push(json!({"urls":tls,"username":username,"credential":credential}));
        }
    } else if relay_only {
        return Err(unavailable);
    }
    Ok((json!(servers), relay_only))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn request(code: &str, session: Option<&str>) -> Request {
        Request {
            party: "party".into(),
            code: code.into(),
            action: if session.is_some() { "poll" } else { "join" }.into(),
            session: session.map(str::to_owned),
            signals: vec![],
            nearby: false,
            position: None,
        }
    }
    #[test]
    fn proximity_requires_two_fresh_positions_in_the_same_match() {
        let mut hub = Hub::default();
        for code in ["a", "b"] {
            let _ = hub.exchange(request(code, None), members()).unwrap();
        }
        let mut room = hub.rooms.remove("party").unwrap();
        let mut a = room.remove("a").unwrap();
        let b = room.get_mut("b").unwrap();
        assert_eq!(gain(&a, b), 1.0);
        a.nearby = true;
        assert_eq!(gain(&a, b), 0.0);
        b.nearby = true;
        assert_eq!(gain(&a, b), 0.0);
        let pos = |x, launch: &str| {
            Some(Position {
                launch: launch.into(),
                xyz: [x, 0.0, 0.0],
            })
        };
        a.position = pos(0.0, "one");
        b.position = pos(2.0, "two");
        assert_eq!(gain(&a, b), 0.0);
        for (x, expected) in [
            (0.0, 1.0),
            (5.0, 1.0),
            (17.5, 0.5),
            (30.0, 0.0),
            (42.0, 0.0),
        ] {
            b.position = pos(x, "one");
            assert_eq!(gain(&a, b), expected);
            assert_eq!(gain(b, &a), expected);
        }
        b.position = pos(0.0, "one");
        b.seen -= Duration::from_secs(3);
        assert_eq!(gain(&a, b), 0.0);
    }
    fn members() -> HashMap<String, i64> {
        HashMap::from([("a".into(), 1), ("b".into(), 2)])
    }
    #[test]
    fn nine_member_party_can_signal_all_eight_peers() {
        let mut hub = Hub::default();
        let roster = (0..9)
            .map(|id| (format!("p{id}"), id))
            .collect::<HashMap<_, _>>();
        for code in roster.keys() {
            let _ = hub.exchange(request(code, None), roster.clone()).unwrap();
        }
        let target = hub.rooms["party"]["p0"].session.clone();
        for code in roster.keys().filter(|code| code.as_str() != "p0") {
            let sender = hub.rooms.get_mut("party").unwrap().get_mut(code).unwrap();
            sender.seen -= Duration::from_secs(1);
            let mut poll = request(code, Some(&sender.session));
            poll.signals.push(Signal {
                to: "p0".into(),
                session: target.clone(),
                kind: "offer".into(),
                sdp: "test".into(),
            });
            let _ = hub.exchange(poll, roster.clone()).unwrap();
        }
        assert_eq!(hub.rooms["party"]["p0"].inbox.len(), 8);
    }

    #[test]
    fn membership_and_session_are_required() {
        let mut hub = Hub::default();
        assert_eq!(
            hub.exchange(request("other", None), members()).unwrap_err(),
            StatusCode::FORBIDDEN
        );
        let Json(reply) = hub.exchange(request("a", None), members()).unwrap();
        let session = reply["session"].as_str().unwrap();
        assert_eq!(
            hub.exchange(request("a", Some("stale")), members())
                .unwrap_err(),
            StatusCode::GONE
        );
        let mut newer = members();
        newer.insert("a".into(), 3);
        assert_eq!(
            hub.exchange(request("a", Some(session)), newer)
                .unwrap_err(),
            StatusCode::GONE
        );
        hub.rooms
            .get_mut("party")
            .unwrap()
            .get_mut("a")
            .unwrap()
            .seen -= Duration::from_secs(17);
        assert_eq!(
            hub.exchange(request("a", Some(session)), members())
                .unwrap_err(),
            StatusCode::GONE
        );
        hub.prune();
        assert!(hub.rooms.is_empty());
    }
    #[test]
    fn hidden_peers_cannot_receive_descriptions() {
        let mut hub = Hub::default();
        let Json(a) = hub.exchange(request("a", None), members()).unwrap();
        let Json(b) = hub.exchange(request("b", None), members()).unwrap();
        let mut poll = request("a", a["session"].as_str());
        poll.signals.push(Signal {
            to: "b".into(),
            session: b["session"].as_str().unwrap().into(),
            kind: "offer".into(),
            sdp: "private".into(),
        });
        hub.rooms
            .get_mut("party")
            .unwrap()
            .get_mut("a")
            .unwrap()
            .seen -= Duration::from_secs(1);
        let Json(reply) = hub
            .exchange(poll, HashMap::from([("a".into(), 1)]))
            .unwrap();
        assert_eq!(reply["peers"], json!([]));
        assert!(hub.rooms["party"]["b"].inbox.is_empty());
    }
}
