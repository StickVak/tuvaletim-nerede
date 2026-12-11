/**
 * Turso'daki mevcut verileri Cloudflare D1'e aktarmak için SQL dosyası üretir (tek seferlik geçiş).
 *
 * Kendi bilgisayarınızda, depo kökünde:
 *   TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… node scripts/turso-to-d1.mjs turso-veri.sql
 *   npx wrangler d1 execute DB --remote --file turso-veri.sql
 *
 * Dosyada kullanıcı e-postaları ve şifre özetleri bulunur: depoya eklemeyin, aktarımdan sonra silin.
 * Tablolar yabancı anahtar sırasıyla yazılır; aynı kimlikli satır varsa (ör. dağıtımda eklenen başlangıç mekanı)
 * Turso'daki hali geçerli olur. Fotoğraflar: Cloudinary adresleri veritabanında kalır ve çalışmaya devam eder
 * (Cloudinary hesabını kapatmayın); yeni yüklemeler R2'ye gider.
 */
import { writeFileSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { sqlValue } from './d1-seed-values.mjs';

const TABLES = ['users', 'places', 'seed_removed', 'votes', 'pending_places', 'favorites', 'status_reports', 'email_codes', 'password_resets', 'trusted_devices'];
const out = process.argv[2];
const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: authToken } = process.env;
if (!out || !url) {
  console.error('Kullanım: TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… node scripts/turso-to-d1.mjs <çıktı.sql>');
  process.exit(1);
}

const client = createClient({ url, authToken });
const lines = ['-- scripts/turso-to-d1.mjs ile Turso\'dan aktarıldı'];
for (const table of TABLES) {
  const rs = await client.execute(`SELECT * FROM ${table}`).catch(() => null);
  if (!rs) {
    console.warn(`[aktarım] ${table}: Turso'da yok, atlandı`);
    continue;
  }
  // Eski sürümlerin base64 fotoğraf sütunu (photo) her zaman boştur; yine de taşınmaz
  const cols = rs.columns.filter((c) => c !== 'photo');
  for (const row of rs.rows) {
    const values = cols.map((c) => sqlValue(typeof row[c] === 'bigint' ? Number(row[c]) : row[c]));
    lines.push(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${values.join(', ')});`);
  }
  console.log(`[aktarım] ${table}: ${rs.rows.length} satır`);
}
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`[aktarım] ${out} yazıldı. Şimdi: npx wrangler d1 execute DB --remote --file ${out}`);
