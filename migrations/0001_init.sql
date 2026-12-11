-- Cloudflare D1 şeması (server/db.js'teki SCHEMA + ADDED_COLUMNS göçlerinin son hali, tek seferde).
-- Uygulama: npx wrangler d1 migrations apply DB --remote (dağıtım komutu bunu her seferinde çalıştırır; uygulanmış
-- göçler atlanır). Turso'dan aktarılan bir veritabanında da güvenle çalışır (IF NOT EXISTS).
-- server/test/d1schema.test.js bu dosyanın Node tarafındaki şemayla birebir aynı sütunları kurduğunu denetler.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TEXT NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  bio TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  tokens_valid_after TEXT,
  username_key TEXT,
  email_key TEXT,
  google_id TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  terms_accepted_at TEXT,
  terms_version TEXT
);

CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  district TEXT,
  address TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  photo TEXT,
  hours TEXT,
  accessible INTEGER NOT NULL DEFAULT 0,
  baby_changing INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  province TEXT,
  toilet_type TEXT,
  public_access INTEGER,
  added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  closed_at TEXT,
  photo_file TEXT,
  photo_credit TEXT
);

CREATE TABLE IF NOT EXISTS votes (
  id INTEGER PRIMARY KEY,
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cleanliness INTEGER NOT NULL,
  comfort INTEGER NOT NULL,
  is_paid INTEGER NOT NULL,
  price_amount REAL,
  comment TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  toilet_type TEXT,
  public_access INTEGER,
  UNIQUE (user_id, place_id)
);

CREATE TABLE IF NOT EXISTS pending_places (
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  district TEXT,
  address TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  photo TEXT,
  hours TEXT,
  accessible INTEGER NOT NULL DEFAULT 0,
  baby_changing INTEGER NOT NULL DEFAULT 0,
  cleanliness INTEGER NOT NULL,
  comfort INTEGER NOT NULL,
  is_paid INTEGER NOT NULL,
  price_amount REAL,
  comment TEXT,
  submitted_at TEXT NOT NULL,
  province TEXT,
  toilet_type TEXT,
  public_access INTEGER,
  photo_file TEXT
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, place_id)
);

CREATE TABLE IF NOT EXISTS status_reports (
  id INTEGER PRIMARY KEY,
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_type TEXT NOT NULL CHECK (report_type IN ('closed', 'no_supplies', 'crowded', 'open')),
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL,
  next_send_at TEXT
);

CREATE TABLE IF NOT EXISTS password_resets (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trusted_devices (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_token_hash TEXT NOT NULL UNIQUE,
  device_label TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  persistent INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS seed_removed (id TEXT PRIMARY KEY);

CREATE INDEX IF NOT EXISTS votes_place ON votes(place_id);
CREATE INDEX IF NOT EXISTS reports_place_time ON status_reports(place_id, created_at);
CREATE INDEX IF NOT EXISTS trusted_devices_user ON trusted_devices(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users(username_key);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users(email_key);
CREATE UNIQUE INDEX IF NOT EXISTS users_google_id ON users(google_id);

-- Mekan listesi önbelleğinin sürümü: Workers'ta her yalıtım (isolate) ayrı bellekte çalışır; places tablosundaki her
-- değişiklik bu sayacı artırır, önbellekler sürüm değişince yenilenir (server/d1.js).
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT OR IGNORE INTO meta (key, value) VALUES ('places_version', 0);
CREATE TRIGGER IF NOT EXISTS places_version_ins AFTER INSERT ON places
BEGIN UPDATE meta SET value = value + 1 WHERE key = 'places_version'; END;
CREATE TRIGGER IF NOT EXISTS places_version_upd AFTER UPDATE ON places
BEGIN UPDATE meta SET value = value + 1 WHERE key = 'places_version'; END;
CREATE TRIGGER IF NOT EXISTS places_version_del AFTER DELETE ON places
BEGIN UPDATE meta SET value = value + 1 WHERE key = 'places_version'; END;
