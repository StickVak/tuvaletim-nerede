/**
 * OpenStreetMap'ten içe aktarılan Türkiye geneli camiler, AVM'ler ve zincir kafeler (server/osm-places.json,
 * scripts/import-osm-places.mjs ile üretilir). Veri © OpenStreetMap katkıcıları, ODbL.
 *
 * Dosya biçimi: { source, timestamp, fields, rows: [[id, name, category, province, district, lat, lng, photo|null], ...] }
 * photo: Wikimedia Commons'taki özgür lisanslı görsel { url, page, author, license, licenseUrl }.
 *
 * Eşitleme seed ile aynı kurala uyar: yalnızca eksik kayıtlar eklenir (yöneticinin düzenlemeleri ezilmez), yöneticinin
 * sildikleri (seed_removed) geri gelmez. Aynı türden (kafede aynı zincirden) bir kullanıcı/seed/yönetici mekanı
 * yakındaysa OSM kaydı eklenmez (aynı AVM'nin iki pini olmasın).
 */
import { existsSync, readFileSync } from 'node:fs';
import { sameKind } from './cafeChains.js';
import { MAPILLARY_ID_RE } from './mapillary.js';

/** Aynı mekan sayılacak en yakın mesafe (m): AVM'ler geniş alanlı, camiler değil */
export const DUPLICATE_RADIUS = { avm: 150, cami: 40, kafe: 40 };
const CHUNK = 400;

const meters = (a, b) => {
  const k = Math.PI / 180;
  const x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k);
  const y = (b.lat - a.lat) * k;
  return Math.sqrt(x * x + y * y) * 6371000;
};

/** Yaklaşık 0,01° (~1 km) hücreli ızgara: yakın mekan araması */
function nearIndex(places) {
  const cell = (lat, lng) => `${Math.floor(lat * 100)}:${Math.floor(lng * 100)}`;
  const grid = new Map();
  for (const p of places) {
    const k = cell(p.lat, p.lng);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  return (p, radius) => {
    const [cy, cx] = [Math.floor(p.lat * 100), Math.floor(p.lng * 100)];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const q of grid.get(`${cy + dy}:${cx + dx}`) ?? []) if (sameKind(p, q) && meters(p, q) <= radius) return true;
    }
    return false;
  };
}

export function readOsmFile(file) {
  if (!file || !existsSync(file)) return [];
  return JSON.parse(readFileSync(file, 'utf8')).rows.map(([id, name, category, province, district, lat, lng, photo]) => ({
    id, name, category, province, district, lat, lng, photo: photo ?? null,
  }));
}

/** Mekanları ve onlara bağlı oy/favori/bildirimleri parça parça siler (Turso'da yabancı anahtar zinciri yok sayılabilir) */
export async function deletePlaces(db, ids) {
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const q = part.map(() => '?').join(',');
    await db.batch(['votes', 'favorites', 'status_reports'].map((t) => [`DELETE FROM ${t} WHERE place_id IN (${q})`, part]).concat([[`DELETE FROM places WHERE id IN (${q})`, part]]));
  }
}

/**
 * Dosya, içe aktarılan OSM mekanlarının kaynağıdır: eksikler parça parça eklenir, dosyada artık olmayan OSM mekanları
 * (dosya yoksa hepsi) oy/favori/bildirimleriyle silinir. Eklenen sayısını döner.
 */
export async function syncOsmPlaces(db, file) {
  const rows = readOsmFile(file);
  const keep = new Set(rows.map((p) => p.id));
  const stale = (await db.all("SELECT id FROM places WHERE source = 'osm'")).map((r) => r.id).filter((id) => !keep.has(id));
  if (stale.length) {
    await deletePlaces(db, stale);
    console.log(`[osm] kaynak dosyada olmayan ${stale.length} OSM mekanı silindi`);
  }
  if (!rows.length) return 0;
  const [existing, removed] = await Promise.all([db.all('SELECT id, name, category, lat, lng FROM places'), db.all('SELECT id FROM seed_removed')]);
  const skip = new Set([...existing, ...removed].map((r) => r.id));
  const near = nearIndex(existing.filter((r) => !r.id.startsWith('osm-')));
  const missing = rows.filter((p) => !skip.has(p.id) && !near(p, DUPLICATE_RADIUS[p.category] ?? 40));
  const now = new Date().toISOString();
  for (let i = 0; i < missing.length; i += CHUNK) {
    await db.batch(
      missing.slice(i, i + CHUNK).map((p) => [
        `INSERT OR IGNORE INTO places (id, name, category, province, district, lat, lng, photo_credit, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'osm', ?, ?)`,
        [p.id, p.name, p.category, p.province, p.district, p.lat, p.lng, p.photo ? JSON.stringify(p.photo) : null, now, now],
      ]),
    );
  }
  return missing.length;
}

/** Commons görsel adresleri (yönlendirme ve CSP yalnızca bunlara izin verir) */
export const COMMONS_IMAGE_HOSTS = ['https://upload.wikimedia.org', 'https://thumb.wikimedia.org'];

/**
 * photo_credit sütunu → Commons: { url, page, author, license, licenseUrl } · Mapillary: { source: 'mapillary', id, … }
 * ya da null (bozuk/izin dışı adres ya da kimlik yok sayılır)
 */
export function photoCredit(raw) {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw);
    if (c?.source === 'mapillary') return MAPILLARY_ID_RE.test(String(c.id)) && typeof c.page === 'string' ? c : null;
    if (typeof c?.url !== 'string' || !COMMONS_IMAGE_HOSTS.some((h) => c.url.startsWith(`${h}/`))) return null;
    return c;
  } catch {
    return null;
  }
}
