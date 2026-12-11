/**
 * server/osm-places.json → D1 eşitleme SQL'i (scripts/d1-sync.mjs, yalnızca dosya değişince çalıştırır).
 * Node sunucusunun açılıştaki syncOsmPlaces()'inin dağıtım anındaki karşılığı:
 * - dosyada olmayan OSM mekanları oy/favori/bildirimleriyle silinir (dosya yoksa hepsi);
 * - yeni kayıtlar eklenir, yöneticinin sildikleri (seed_removed) geri gelmez;
 * - var olan ve yöneticinin dokunmadığı (updated_at = created_at) kayıtların ad/konum/fotoğrafı tazelenir.
 * Statik dosya (scripts/osm-static.mjs) aynı dosyadan üretilir; ikisi tutarlıdır.
 */
import { readOsmFile } from '../server/osmPlaces.js';
import { sqlValue } from './d1-seed-values.mjs';

const CHUNK = 200; // D1: ifade başına en fazla 100 KB SQL

export function osmSyncSql(file, hash) {
  const rows = file ? readOsmFile(file) : [];
  const now = new Date().toISOString();
  const out = ['-- scripts/d1-osm-sql.mjs tarafından üretildi; elle düzenlemeyin.', 'CREATE TABLE IF NOT EXISTS osm_keep (id TEXT PRIMARY KEY);', 'DELETE FROM osm_keep;'];
  for (let i = 0; i < rows.length; i += 500) {
    out.push(`INSERT INTO osm_keep (id) VALUES ${rows.slice(i, i + 500).map((p) => `(${sqlValue(p.id)})`).join(',')};`);
  }
  const stale = "SELECT id FROM places WHERE source = 'osm' AND id NOT IN (SELECT id FROM osm_keep)";
  for (const t of ['votes', 'favorites', 'status_reports']) out.push(`DELETE FROM ${t} WHERE place_id IN (${stale});`);
  out.push(`DELETE FROM places WHERE id IN (${stale});`);
  for (let i = 0; i < rows.length; i += CHUNK) {
    const values = rows.slice(i, i + CHUNK).map((p) =>
      `(${[p.id, p.name, p.category, p.province, p.district, p.lat, p.lng, p.photo ? JSON.stringify(p.photo) : null].map(sqlValue).join(', ')})`);
    out.push(
      `INSERT INTO places (id, name, category, province, district, lat, lng, photo_credit, source, created_at, updated_at) ` +
        `SELECT column1, column2, column3, column4, column5, column6, column7, column8, 'osm', ${sqlValue(now)}, ${sqlValue(now)} ` +
        `FROM (VALUES ${values.join(', ')}) WHERE column1 NOT IN (SELECT id FROM seed_removed) ` +
        `ON CONFLICT (id) DO UPDATE SET name = excluded.name, category = excluded.category, province = excluded.province, district = excluded.district, ` +
        `lat = excluded.lat, lng = excluded.lng, photo_credit = excluded.photo_credit ` +
        `WHERE places.source = 'osm' AND places.updated_at = places.created_at AND (places.name IS NOT excluded.name OR places.category IS NOT excluded.category ` +
        `OR places.province IS NOT excluded.province OR places.district IS NOT excluded.district OR places.lat IS NOT excluded.lat OR places.lng IS NOT excluded.lng ` +
        `OR places.photo_credit IS NOT excluded.photo_credit);`,
    );
  }
  out.push('DROP TABLE osm_keep;');
  out.push(
    `INSERT INTO settings (key, value, updated_at) VALUES ('osm_hash', ${sqlValue(hash)}, ${sqlValue(now)}) ` +
      'ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;',
  );
  return `${out.join('\n')}\n`;
}
