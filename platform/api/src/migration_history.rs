//! Before builds used git archive, seven migrations were shipped from a
//! Windows checkout with CRLF on just the final one or two lines.
use sqlx::{
    PgPool,
    migrate::{Migration, Migrator},
};

fn alternate_line_endings(source: &Migration) -> Option<Migration> {
    let count = match source.version {
        1 | 2 | 4 | 5 | 7 | 11 => 1,
        3 => 2,
        _ => return None,
    };
    let sql = source.sql.replace("\r\n", "\n");
    let mut lines: Vec<_> = sql.split_inclusive('\n').collect();
    let suffix = lines.split_off(lines.len().checked_sub(count)?);
    let original = if source.sql.contains("\r\n") {
        sql
    } else {
        lines.concat() + &suffix.concat().replace('\n', "\r\n")
    };
    Some(Migration::new(
        source.version,
        source.description.clone(),
        source.migration_type,
        original.into(),
        source.no_tx,
    ))
}

pub async fn select_applied(pool: &PgPool, runner: &mut Migrator) -> Result<(), sqlx::Error> {
    if !sqlx::query_scalar::<_, bool>("SELECT to_regclass('_sqlx_migrations') IS NOT NULL")
        .fetch_one(pool)
        .await?
    {
        return Ok(());
    }
    let history = sqlx::query_as::<_, (i64, Vec<u8>)>(
        "SELECT version, checksum FROM _sqlx_migrations WHERE version <= 11 AND success",
    )
    .fetch_all(pool)
    .await?;
    for item in runner.migrations.to_mut() {
        let Some((_, saved)) = history.iter().find(|(v, _)| *v == item.version) else {
            continue;
        };
        if item.checksum.as_ref() != saved.as_slice() {
            // SQLx still validates every migration. Never change the database's
            // history or accept a checksum without reproducing the exact bytes.
            if let Some(old) =
                alternate_line_endings(item).filter(|m| m.checksum.as_ref() == saved.as_slice())
            {
                *item = old;
            }
        }
    }
    Ok(())
}

#[test]
fn reproduces_pre_archive_sql_without_changing_statements() {
    let runner = sqlx::migrate!();
    let copies: Vec<_> = runner.iter().filter_map(alternate_line_endings).collect();
    assert_eq!(copies.len(), 7);
    let expected = [
        "15d6b7fe9c2a6a4c",
        "6293edc92e617b17",
        "f1d884297967c128",
        "c9106ef3507c1fbd",
        "77fee6e318ad60fc",
        "2342c6ce582c7980",
        "c45fa43a5f975484",
    ];
    for (alternate, prefix) in copies.into_iter().zip(expected) {
        let old = if alternate.sql.contains("\r\n") {
            alternate
        } else {
            alternate_line_endings(&alternate).unwrap()
        };
        assert_eq!(
            format!(
                "{:016x}",
                u64::from_be_bytes(old.checksum[..8].try_into().unwrap())
            ),
            prefix
        );
        let current = runner.iter().find(|m| m.version == old.version).unwrap();
        assert_eq!(
            old.sql.replace("\r\n", "\n"),
            current.sql.replace("\r\n", "\n")
        );
    }
}
