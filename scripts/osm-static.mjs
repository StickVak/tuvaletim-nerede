/**
 * server/osm-places.json → dist/osm/places-<sürüm>.json (Cloudflare statik dosyası) + dist/osm-manifest.json.
 *
 * On binlerce düz OSM mekanı her istekte veritabanından okunup serileştirilmez: istemci bu dosyayı doğrudan indirir
 * (Worker'a, D1'e ve işlemci süresine yük yok; tarayıcı önbelleği değişmez adla süresiz tutar). API yalnızca değişen
 * kısımları gönderir (server/routes/places.js → listWithStaticRows). Satır biçimi API'nin kompakt satırıyla aynıdır.
 * Dosya adı içerik özetidir: veri değişince adres de değişir. Worker açılışta manifest'i okur (worker/index.js).
 *
 * Kullanım: node scripts/osm-static.mjs [dist]   (npm run build:cf çalıştırır)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readOsmFile } from '../server/osmPlaces.js';
import { compactRow } from '../server/routes/places.js';

const dist = process.argv[2] ?? 'dist';
const src = new URL('../server/osm-places.json', import.meta.url);
rmSync(join(dist, 'osm'), { recursive: true, force: true });
rmSync(join(dist, 'osm-manifest.json'), { force: true });
if (!existsSync(src)) {
  console.log('[osm] server/osm-places.json yok: statik OSM dosyası üretilmedi');
  process.exit(0);
}
const rows = readOsmFile(src.pathname).map((p) => compactRow({ ...p, photo_credit: p.photo ? JSON.stringify(p.photo) : null }));
const body = JSON.stringify(rows);
const version = createHash('sha256').update(readFileSync(src)).digest('hex').slice(0, 12);
const url = `/osm/places-${version}.json`;
mkdirSync(join(dist, 'osm'), { recursive: true });
writeFileSync(join(dist, url), body);
writeFileSync(join(dist, 'osm-manifest.json'), JSON.stringify({ version, url, count: rows.length }));
console.log(`[osm] ${rows.length} mekan → ${dist}${url} (${(body.length / 1024 / 1024).toFixed(1)} MB)`);
