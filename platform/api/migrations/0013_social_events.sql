-- Wake the open event streams of the players whose party, invitations or friends changed.
-- The payload is only a player ID. Every API instance listens and loads the state itself.
CREATE FUNCTION social_notify(players text[]) RETURNS void LANGUAGE sql AS $$
    SELECT pg_notify('social', player) FROM (SELECT DISTINCT unnest(players) AS player) p WHERE player IS NOT NULL
$$;
CREATE FUNCTION party_audience(party_id text) RETURNS text[] LANGUAGE sql STABLE AS $$
    SELECT array(SELECT player FROM party_members WHERE party=party_id UNION SELECT player FROM party_invites WHERE party=party_id)
$$;

CREATE FUNCTION social_party() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM social_notify(party_audience(NEW.id)); RETURN NULL; END $$;
CREATE TRIGGER social_party AFTER UPDATE ON parties FOR EACH ROW
    WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION social_party();

CREATE FUNCTION social_seat() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE seat record := coalesce(NEW, OLD);
BEGIN PERFORM social_notify(party_audience(seat.party) || seat.player); RETURN NULL; END $$;
CREATE TRIGGER social_member AFTER INSERT OR DELETE ON party_members FOR EACH ROW EXECUTE FUNCTION social_seat();
CREATE TRIGGER social_member_state AFTER UPDATE ON party_members FOR EACH ROW
    WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION social_seat();
CREATE TRIGGER social_message AFTER INSERT ON party_messages FOR EACH ROW EXECUTE FUNCTION social_seat();

CREATE FUNCTION social_invite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM social_notify(ARRAY[(coalesce(NEW, OLD)).player]); RETURN NULL; END $$;
CREATE TRIGGER social_invite AFTER INSERT OR DELETE ON party_invites FOR EACH ROW EXECUTE FUNCTION social_invite();

CREATE FUNCTION social_block() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pair record := coalesce(NEW, OLD);
BEGIN PERFORM social_notify(ARRAY[pair.owner, pair.target]); RETURN NULL; END $$;
CREATE TRIGGER social_block AFTER INSERT OR DELETE ON player_blocks FOR EACH ROW EXECUTE FUNCTION social_block();

CREATE FUNCTION social_name() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM social_notify(party_audience((SELECT party FROM party_members WHERE player=NEW.id))); RETURN NULL; END $$;
CREATE TRIGGER social_name AFTER UPDATE OF name ON profiles FOR EACH ROW
    WHEN (OLD.name IS DISTINCT FROM NEW.name) EXECUTE FUNCTION social_name();
