/**
 * Cloudflare D1'i dağıtıma hazırlar (npm run db:cf → --remote, npm run dev:worker → --local):
 *   1. migrations/ klasöründeki yeni göçler
 *   2. başlangıç mekanları (server/seed-places.json; küçük, her seferinde)
 *   3. Türkiye geneli OSM mekanları (server/osm-places.json) — YALNIZCA dosya değiştiyse (özeti settings.osm_hash'te):
 *      on binlerce satırı her dağıtımda yeniden yazmak D1'in ücretsiz yazma/okuma kotasını boşa harcar.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { osmSyncSql } from './d1-osm-sql.mjs';

const mode = process.argv.includes('--local') ? '--local' : '--remote';
const wrangler = (...args) => execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const run = (...args) => console.log(wrangler(...args).trim().split('\n').slice(-3).join('\n'));

console.log(`[d1] göçler (${mode})`);
run('d1', 'migrations', 'apply', 'DB', mode);

console.log('[d1] başlangıç mekanları');
execFileSync(process.execPath, ['scripts/d1-seed.mjs', '.wrangler/d1-seed.sql'], { stdio: 'inherit' });
run('d1', 'execute', 'DB', mode, '--yes', '--file', '.wrangler/d1-seed.sql');

const osmFile = 'server/osm-places.json';
const hash = existsSync(osmFile) ? createHash('sha256').update(readFileSync(osmFile)).digest('hex').slice(0, 12) : 'none';
let current = null;
try {
  const out = JSON.parse(wrangler('d1', 'execute', 'DB', mode, '--json', '--command', "SELECT value FROM settings WHERE key = 'osm_hash'"));
  current = out?.[0]?.results?.[0]?.value ?? null;
} catch (e) {
  console.warn(`[d1] osm_hash okunamadı (${e.message.split('\n')[0]}); OSM eşitlemesi yapılacak`);
}
if (current === hash) {
  console.log(`[d1] OSM mekanları güncel (${hash}); atlandı`);
} else {
  console.log(`[d1] OSM mekanları eşitleniyor: ${current ?? '(yok)'} → ${hash}`);
  mkdirSync('.wrangler', { recursive: true });
  writeFileSync('.wrangler/d1-osm.sql', osmSyncSql(existsSync(osmFile) ? osmFile : null, hash));
  run('d1', 'execute', 'DB', mode, '--yes', '--file', '.wrangler/d1-osm.sql');
}
