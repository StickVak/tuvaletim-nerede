-- Türkiye geneli OSM mekanları (on binlerce satır) için: mekan listesi bütün places tablosunu taramadan
-- OSM dışı mekanları ve düzenlenmiş OSM kayıtlarını okur (server/routes/places.js → specialRows, OSM_CHANGED).
-- Kısmi indeksin koşulu OSM_CHANGED ile birebir aynı olmalı (sorgu planlayıcısı ancak öyle kullanır).
-- server/db.js'te de aynısı (PLACES_INDEXES).
CREATE INDEX IF NOT EXISTS places_source ON places(source);
CREATE INDEX IF NOT EXISTS places_osm_changed ON places(id) WHERE source = 'osm' AND (closed_at IS NOT NULL OR photo_file IS NOT NULL OR address IS NOT NULL OR hours IS NOT NULL
  OR accessible != 0 OR baby_changing != 0 OR toilet_type IS NOT NULL OR public_access IS NOT NULL OR updated_at != created_at);
