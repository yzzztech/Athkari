CREATE TABLE IF NOT EXISTS subs (
  endpoint  TEXT PRIMARY KEY,
  p256dh    TEXT NOT NULL,
  auth      TEXT NOT NULL,
  lat       REAL NOT NULL,
  lon       REAL NOT NULL,
  prefs     TEXT NOT NULL,
  next_at   INTEGER NOT NULL,
  next_kind TEXT NOT NULL,
  seen_at   INTEGER NOT NULL,
  test_at   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS subs_next ON subs (next_at);
