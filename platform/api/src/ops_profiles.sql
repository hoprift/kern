-- Auth accounts can exist before their first authenticated platform request.
WITH page AS (
    SELECT id, name, email, "createdAt" AS registered
    FROM "user" WHERE id > $1 ORDER BY id LIMIT $2
), ranked_results AS (
    SELECT r.*, row_number() OVER (
        PARTITION BY player ORDER BY recorded DESC, game, match_id
    ) AS position
    FROM results r JOIN page ON page.id = r.player
), history AS (
    SELECT player, max(recorded) AS latest,
        jsonb_agg(jsonb_build_object(
            'gameId', game,
            'at', floor(extract(epoch FROM recorded) * 1000)::bigint,
            'result', CASE WHEN won THEN 'Win' ELSE 'Loss' END,
            'minutes', round(duration_ms / 60000.0, 2)
        ) ORDER BY position) AS matches
    FROM ranked_results WHERE position <= 5000 GROUP BY player
), connections AS (
    SELECT page.id, CASE WHEN sender = page.id THEN recipient ELSE sender END AS friend
    FROM friends JOIN page ON page.id IN (sender, recipient) WHERE accepted
), friendships AS (
    SELECT id, count(*) AS total, (array_agg(friend ORDER BY friend))[1:10000] AS friends
    FROM connections GROUP BY id
)
SELECT jsonb_build_object(
    'id', u.id,
    'name', coalesce(nullif(trim(p.name), ''), nullif(left(trim(u.name), 256), ''), u.id),
    'registeredAt', floor(extract(epoch FROM u.registered) * 1000)::bigint,
    'lastActive', greatest(
        floor(extract(epoch FROM greatest(u.registered, p.seen_at, p.played_at, h.latest)) * 1000)::bigint,
        (SELECT max(v.saved) FROM studio_projects project
         JOIN studio_versions v ON v.project = project.id AND v.version = project.head
         WHERE project.player = u.id AND NOT project.deleted)
    ),
    'plan', CASE WHEN s.expires > now() THEN s.plan ELSE 'Free' END,
    'subscription', CASE WHEN s.player IS NULL THEN 'None'
                         WHEN s.expires > now() THEN 'Active' ELSE 'Expired' END,
    'balance', available_credits(u.id),
    'consumed', coalesce((SELECT sum(charged) FROM credit_reservations
                          WHERE player = u.id AND state = 'settled'), 0),
    'transactionCount', (SELECT count(*) FROM ledger WHERE player = u.id),
    'matchCount', (SELECT count(*) FROM results WHERE player = u.id),
    'friendCount', coalesce(f.total, 0),
    'transactions', ARRAY(
        SELECT jsonb_build_object(
            'at', floor(extract(epoch FROM l.created) * 1000)::bigint,
            'amount', l.delta,
            'description', l.reason
        )
        FROM ledger l WHERE l.player = u.id ORDER BY l.created DESC, l.event LIMIT 5000
    ),
    'friends', coalesce(f.friends, ARRAY[]::text[]),
    'matches', coalesce(h.matches, '[]'::jsonb)
) || jsonb_strip_nulls(jsonb_build_object('email', nullif(trim(u.email), '')))
FROM page u
LEFT JOIN profiles p ON p.id = u.id
LEFT JOIN subscriptions s ON s.player = u.id
LEFT JOIN history h ON h.player = u.id
LEFT JOIN friendships f ON f.id = u.id
ORDER BY u.id
