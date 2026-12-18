CREATE TABLE games (
  id text PRIMARY KEY, title text NOT NULL, url text NOT NULL
);
INSERT INTO games VALUES ('apex','Apex Rush','https://racing.ahsmus.com/'),
                         ('riptide','Riptide','https://shooter.ahsmus.com/');

CREATE TABLE profiles (
  id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  name text NOT NULL, code text UNIQUE NOT NULL DEFAULT replace(gen_random_uuid()::text,'-',''),
  avatar text NOT NULL DEFAULT 'violet' CHECK (avatar IN ('violet','mint','lime'))
);

CREATE TABLE game_data (
  player text REFERENCES profiles ON DELETE CASCADE,
  game text REFERENCES games,
  revision bigint NOT NULL DEFAULT 0,
  state jsonb NOT NULL DEFAULT '{}',
  favorite boolean NOT NULL DEFAULT false,
  PRIMARY KEY(player,game)
);
CREATE TABLE tickets (
  digest bytea PRIMARY KEY, player text NOT NULL REFERENCES profiles ON DELETE CASCADE,
  sid text NOT NULL REFERENCES "session" ON DELETE CASCADE,
  game text NOT NULL REFERENCES games, expires timestamptz NOT NULL
);
CREATE INDEX ON tickets(expires);
CREATE TABLE results (
  game text REFERENCES games, match_id text, player text REFERENCES profiles ON DELETE CASCADE,
  score integer NOT NULL CHECK(score>=0), won boolean NOT NULL,
  recorded timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(game,match_id,player)
);
CREATE INDEX ON results(game,player,score);
CREATE TABLE rewards (
  player text REFERENCES profiles ON DELETE CASCADE, game text REFERENCES games,
  kind text CHECK (kind IN ('inventory','achievement')), item text, PRIMARY KEY(player,game,kind,item)
);
CREATE TABLE friends (
  sender text REFERENCES profiles ON DELETE CASCADE, recipient text REFERENCES profiles ON DELETE CASCADE,
  accepted boolean NOT NULL DEFAULT false, CHECK(sender<>recipient), PRIMARY KEY(sender,recipient)
);
CREATE UNIQUE INDEX one_friendship ON friends(least(sender,recipient),greatest(sender,recipient));
CREATE TABLE ledger (
  event text PRIMARY KEY, player text NOT NULL REFERENCES profiles ON DELETE CASCADE,
  delta integer NOT NULL, reason text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ledger(player);
CREATE TABLE subscriptions (
  player text PRIMARY KEY REFERENCES profiles ON DELETE CASCADE, plan text NOT NULL,
  expires timestamptz NOT NULL
);
