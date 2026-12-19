-- A client may choose its Studio ID. Never attribute a catalog game to a
-- Studio owner on that basis. Page by the same raw IDs used by policy checks.
WITH page AS (
    (SELECT id FROM games WHERE id > $1 ORDER BY id LIMIT $2)
    UNION
    (SELECT id FROM studio_projects WHERE id > $1 ORDER BY id LIMIT $2)
    ORDER BY id LIMIT $2
)
SELECT jsonb_strip_nulls(jsonb_build_object(
    'id', page.id,
    'name', coalesce(nullif(left(trim(regexp_replace(
        coalesce(g.title, current_save.snapshot->>'title'), '[[:space:][:cntrl:]]+', ' ', 'g'
    )), 128), ''), left(trim(page.id), 128)),
    'creatorId', p.player,
    'plays', activity.plays,
    'avgMinutes', activity.avg_minutes,
    'createdAt', initial.saved,
    'status', CASE WHEN g.id IS NOT NULL THEN 'published'
                   WHEN p.deleted THEN 'removed' ELSE 'draft' END,
    -- Studio records immutable saves, not releases. A snapshot's client-
    -- supplied flags and run counts are not authoritative publication or play data.
    'deployments', '[]'::jsonb,
    'versions', ARRAY(
        SELECT jsonb_build_object('version', v.version::text, 'at', v.saved)
        FROM studio_versions v WHERE v.project = p.id
        ORDER BY v.version DESC LIMIT 1000
    )
))
FROM page
LEFT JOIN games g ON g.id = page.id
-- One completed play per player and match. Unknown durations do not affect the mean.
LEFT JOIN LATERAL (
    SELECT count(*) AS plays, round(avg(duration_ms) / 60000.0, 2) AS avg_minutes
    FROM results WHERE game = g.id
) activity ON true
LEFT JOIN studio_projects p ON g.id IS NULL AND p.id = page.id
LEFT JOIN studio_versions initial ON initial.project = p.id AND initial.version = 1
LEFT JOIN studio_versions current_save ON current_save.project = p.id AND current_save.version = p.head
ORDER BY page.id
