use super::*;

const PREFIX: &str = "hoprift-plan/1\n";

pub(super) fn parse(p: &Value) -> Result<Option<Value>, Error> {
    let Some(source) = p.get("codexSource") else {
        return Ok(None);
    };
    let source = source.as_str().ok_or(INVALID)?;
    if source.is_empty()
        || source.encode_utf16().count() > 48000
        || p.get("definition").is_some()
        || p.get("forma").is_some()
    {
        return Err(INVALID);
    }
    let Some(data) = source.strip_prefix(PREFIX) else {
        return Ok(None);
    };
    if data.len() > 4096 {
        return Err(INVALID);
    }
    Ok(Some(serde_json::from_str(data).map_err(|_| INVALID)?))
}

// A client cannot opt into script execution by changing the manifest.
// Historical copies must match one of this account's actual snapshots.
pub(super) async fn guard(
    tx: &mut Tx,
    owner: &str,
    previous: Option<&Value>,
    p: &Value,
) -> Result<(), Error> {
    let plan = parse(p)?.is_some();
    let script = p.get("codexSource").is_some() && !plan;
    if let Some(old) = previous {
        let old_plan = parse(old)?.is_some();
        if old_plan && !plan || script && old.get("codexSource").is_none() {
            return Err(INVALID);
        }
    } else if script {
        let owned = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM studio_projects p JOIN studio_versions v ON p.id=v.project
             WHERE p.player=$1 AND NOT p.deleted AND v.snapshot->>'codexSource'=$2 AND v.snapshot->>'playerMode'=$3)"
        ).bind(owner).bind(p["codexSource"].as_str()).bind(p["playerMode"].as_str())
         .fetch_one(&mut **tx).await.map_err(db)?;
        if !owned {
            return Err(INVALID);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recognize_data_and_keep_script_snapshots() {
        assert!(
            parse(&json!({"codexSource":"function frame(){}"}))
                .unwrap()
                .is_none()
        );
        assert!(
            parse(&json!({"codexSource":"hoprift-plan/1\n{}"}))
                .unwrap()
                .is_some()
        );
        assert!(parse(&json!({"codexSource":"hoprift-plan/1\nerror"})).is_err());
        assert!(parse(&json!({"codexSource":"hoprift-plan/1\n{}","definition":{}})).is_err());
    }
}
