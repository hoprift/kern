-- Local catalog fallback. Launch tickets use CASTAWAY_ORIGIN from the API environment.
INSERT INTO games (id, title, url)
VALUES ('castaway', 'Castaway', 'http://127.0.0.1:5195')
ON CONFLICT (id) DO NOTHING;
