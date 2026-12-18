ALTER TABLE parties ADD COLUMN lobby_at timestamptz;
CREATE TABLE party_exclusions (
    party text REFERENCES parties ON DELETE CASCADE,
    player text REFERENCES profiles ON DELETE CASCADE,
    PRIMARY KEY (party,player)
);
CREATE TABLE player_blocks (
    owner text REFERENCES profiles ON DELETE CASCADE,
    target text REFERENCES profiles ON DELETE CASCADE,
    PRIMARY KEY (owner,target),
    CHECK (owner<>target)
);
CREATE VIEW blocked_pairs AS
    SELECT owner AS player, target AS other FROM player_blocks
    UNION ALL SELECT target, owner FROM player_blocks;
