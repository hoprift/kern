ALTER TABLE profiles ADD COLUMN seen_at timestamptz;
CREATE INDEX profiles_name_prefix ON profiles (lower(name) text_pattern_ops);

CREATE TABLE parties (
    id text PRIMARY KEY DEFAULT replace(gen_random_uuid()::text,'-',''),
    leader text NOT NULL REFERENCES profiles ON DELETE CASCADE,
    game text REFERENCES games,
    room text,
    expires timestamptz NOT NULL DEFAULT now() + interval '12 hours'
);
CREATE INDEX parties_expiry ON parties(expires);
CREATE TABLE party_members (
    player text PRIMARY KEY REFERENCES profiles ON DELETE CASCADE,
    party text NOT NULL REFERENCES parties ON DELETE CASCADE,
    joined timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX party_members_group ON party_members(party);
CREATE TABLE party_invites (
    player text REFERENCES profiles ON DELETE CASCADE,
    party text REFERENCES parties ON DELETE CASCADE,
    PRIMARY KEY(player,party)
);
CREATE TABLE party_messages (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    party text NOT NULL REFERENCES parties ON DELETE CASCADE,
    player text NOT NULL REFERENCES profiles ON DELETE CASCADE,
    body text NOT NULL,
    sent timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX party_history ON party_messages(party,id);
ALTER TABLE profiles ADD COLUMN playing text REFERENCES games, ADD COLUMN played_at timestamptz;
