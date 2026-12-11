-- Yönetici ayarları (anahtar → değer). İlk kullanım: Android uygulamasının zorunlu en düşük sürümü
-- (android_min_version, bkz. server/android.js). server/db.js'teki SCHEMA'da da aynısı var.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
