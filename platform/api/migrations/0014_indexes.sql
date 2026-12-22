-- The second half of symmetric lookups and the cascades of a logout scanned whole tables.
CREATE INDEX IF NOT EXISTS friends_recipient ON friends(recipient);
CREATE INDEX IF NOT EXISTS player_blocks_target ON player_blocks(target);
CREATE INDEX IF NOT EXISTS party_invites_party ON party_invites(party);
CREATE INDEX IF NOT EXISTS tickets_session ON tickets(sid);
CREATE INDEX IF NOT EXISTS game_sessions_session ON game_sessions(sid);
