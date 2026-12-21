INSERT INTO games (id, title, url)
VALUES ('toypanic', 'Toy Panic', 'http://127.0.0.1:5196')
ON CONFLICT (id) DO NOTHING;
