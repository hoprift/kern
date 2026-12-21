use super::*;

pub(super) const CURRENT_KERN: &str = "0.50.0";
const CURRENT_SDK: &str = "1.6.0";

pub(super) fn identifier(id: &str) -> Result<(), Error> {
    checked(id, 512)?;
    if matches!(id, "." | "..") || id.contains(['/', '\\']) {
        return Err(INVALID);
    }
    Ok(())
}

// Only the project choice is persisted. Studio has no registered network runtime.
pub(super) fn player_mode(p: &mut Value, previous: Option<&Value>) -> Result<(), Error> {
    let fields = p.as_object_mut().ok_or(INVALID)?;
    let mode = fields
        .get("playerMode")
        .or(previous)
        .and_then(Value::as_str)
        .ok_or(INVALID)?;
    if previous.is_some_and(|saved| saved != mode) {
        return Err(INVALID);
    }
    match mode {
        "singleplayer" => {
            fields.insert("maxPlayers".into(), json!(1));
        }
        "multiplayer" => {
            fields.remove("maxPlayers");
        }
        _ => return Err(INVALID),
    }
    if let Some(saved) = previous {
        fields.insert("playerMode".into(), saved.clone());
    }
    Ok(())
}

pub(super) fn stored(p: &mut Value) -> Result<(), Error> {
    if !matches!(
        p["playerMode"].as_str(),
        Some("singleplayer" | "multiplayer")
    ) {
        p.as_object_mut()
            .ok_or(INVALID)?
            .insert("playerMode".into(), json!("singleplayer"));
    }
    player_mode(p, None)
}

fn turns(value: &Value) -> bool {
    value.as_array().is_some_and(|items| {
        items.iter().all(|turn| {
            turn["prompt"].is_string()
                && turn["reply"].is_string()
                && turn.get("images").is_none_or(|images| {
                    images.as_array().is_some_and(|items| {
                        items.iter().all(|image| {
                            image
                                .as_str()
                                .is_some_and(|src| src.starts_with("data:image/"))
                        })
                    })
                })
        })
    })
}

// Keep this allowlist in sync with Studio/player/definition.ts. Never resolve client URLs.
pub(super) fn definition(value: &Value) -> Result<(), Error> {
    let kern = value["kern"].as_str().ok_or(INVALID)?;
    if !matches!(kern, CURRENT_KERN | "0.39.1" | "0.21.0") {
        return Err(INVALID);
    }
    let seconds = value["seconds"].as_i64().ok_or(INVALID)?;
    if !matches!(seconds, 60 | 90)
        || *value
            != json!({
                "schema":1,"game":"markerRound","kern":kern,
                "pin":{
                    "world":{"id":"switchback","revision":0},
                    "manifestHash":"75ed559f122c741f621daf4b78a72af01a2671946649a9e3a389bc5873830f74",
                    "sourceHash":"d4154498287b898455dffe31b5a0dde80e35bd1be1f978930328ac90ab31c2fd",
                    "assets":{}
                },
                "spawn":"start","goals":["gate1","gate2","gate3"],"seconds":seconds
            })
    {
        return Err(INVALID);
    }
    Ok(())
}

pub(super) async fn project(
    tx: &mut Tx,
    owner: &str,
    id: &str,
    p: &mut Value,
    generated: bool,
) -> Result<(), Error> {
    if p["id"] != id
        || !p["title"].is_string()
        || !matches!(p["mode"].as_str(), Some("collect" | "dodge"))
        || !matches!(p["difficulty"].as_str(), Some("Easy" | "Normal" | "Hard"))
        || !matches!(p["theme"].as_str(), Some("Sunset" | "Ocean" | "Forest"))
        || !["updated", "runs", "best"]
            .iter()
            .all(|key| p[*key].is_number())
        || !p.get("chat").is_none_or(turns)
        || !p.get("threads").is_none_or(|v| {
            v.as_array().is_some_and(|threads| {
                threads
                    .iter()
                    .all(|t| t["id"].is_string() && turns(&t["turns"]))
            })
        })
    {
        return Err(INVALID);
    }
    if !generated && let Some(value) = p.get("definition") {
        definition(value)?;
    }
    let mut files = Vec::new();
    if let Some(manifest) = p.get("manifest") {
        for item in manifest["artifacts"].as_array().ok_or(INVALID)? {
            let file = item.as_str().ok_or(INVALID)?;
            identifier(file)?;
            files.push(file.to_owned());
        }
        if !files.is_empty() {
            let found = sqlx::query_scalar::<_, String>(
                "SELECT id FROM studio_files WHERE player=$1 AND id=ANY($2) FOR SHARE",
            )
            .bind(owner)
            .bind(&files)
            .fetch_all(&mut **tx)
            .await
            .map_err(db)?;
            if found.len() != files.len() {
                return Err(MISSING);
            }
        }
    }
    p.as_object_mut().ok_or(INVALID)?.remove("versions");
    if let Some(plan) = plans::parse(p)? {
        let mut verified = island::run_tool("STUDIO_SCOPE_ROOT", &["check.mjs"], plan).await?;
        verified["player"] = json!("hoprift-plan/1");
        verified["artifacts"] = json!(files);
        p["manifest"] = verified;
        return Ok(());
    }
    let kern = p["definition"]["kern"].as_str().unwrap_or(CURRENT_KERN);
    p["manifest"] = json!({"player":if p.get("definition").is_some() {"markerRound-v1"} else {"legacy-v1"},
        "kern":kern,"sdk":CURRENT_SDK,"artifacts":files});
    Ok(())
}
