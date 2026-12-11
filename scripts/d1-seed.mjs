/**
 * server/seed-places.json → D1 için SQL (npm run deploy:worker her dağıtımda uygular).
 *
 * Node sunucusunun açılıştaki seed eşitlemesinin (server/db.js) aynısı, ama dağıtım anında: Cloudflare'in ücretsiz
 * planında bir istek en fazla 50 D1 sorgusu yapabildiği için yüzlerce mekanı Worker açılırken eklemek mümkün değil.
 * - Veritabanında olmayan ve yöneticinin silmediği (seed_removed) mekanlar eklenir; var olanlara dokunulmaz
 *   (yöneticinin düzenlemeleri ezilmez).
 * - Seed dosyasından çıkarılan başlangıç mekanları oy/favori/bildirimleriyle silinir (boş dosya hiçbir şeyi silmez).
 * - İli belirtilmemiş kayıtların ili ilçe adından bulunur (server/turkey.js, açılıştaki göçle aynı kural).
 *
 * Kullanım: node scripts/d1-seed.mjs [çıktı.sql]   (varsayılan .wrangler/d1-seed.sql)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { resolveLocation } from '../server/turkey.js';
import { sqlValue } from './d1-seed-values.mjs';

const out = process.argv[2] ?? '.wrangler/d1-seed.sql';
const seed = JSON.parse(readFileSync(new URL('../server/seed-places.json', import.meta.url), 'utf8'));

const now = new Date().toISOString();
const lines = ['-- scripts/d1-seed.mjs tarafından üretildi; elle düzenlemeyin.'];
for (const p of seed) {
  let { province = null, district = null } = p;
  if (!province && district) {
    const loc = resolveLocation({ district, near: p });
    if (typeof loc !== 'string') ({ province, district } = loc);
  }
  const values = [p.id, p.name, p.category, province, district, p.address, p.lat, p.lng, p.hours, !!p.accessible, !!p.babyChanging,
    p.toiletType ?? null, p.publicAccess ?? null, 'seed', now, now].map(sqlValue);
  lines.push(
    `INSERT OR IGNORE INTO places (id, name, category, province, district, address, lat, lng, hours, accessible, baby_changing, toilet_type, public_access, source, created_at, updated_at) ` +
      `SELECT ${values.join(', ')} WHERE NOT EXISTS (SELECT 1 FROM seed_removed WHERE id = ${sqlValue(p.id)});`,
  );
}
if (Array.isArray(seed) && seed.length) {
  const stale = `SELECT id FROM places WHERE source = 'seed' AND id NOT IN (${seed.map((p) => sqlValue(p.id)).join(', ')})`;
  for (const t of ['votes', 'favorites', 'status_reports']) lines.push(`DELETE FROM ${t} WHERE place_id IN (${stale});`);
  lines.push(`DELETE FROM places WHERE id IN (${stale});`);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`[d1-seed] ${seed.length} başlangıç mekanı → ${out}`);
