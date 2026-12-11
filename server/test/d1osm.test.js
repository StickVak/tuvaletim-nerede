import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { osmSyncSql } from '../../scripts/d1-osm-sql.mjs';

const MIGRATIONS = new URL('../../migrations/', import.meta.url);
const file = (dir, rows) => {
  const f = join(dir, `osm-${Math.random()}.json`);
  writeFileSync(f, JSON.stringify({ fields: [], rows }));
  return f;
};

test('D1 OSM eşitlemesi: ekler, silineni geri getirmez, dokunulmamışı tazeler, düzenleneni korur, dosyadan çıkanı siler', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-d1osm-'));
  try {
    const c = createClient({ url: `file:${join(dir, 'd.db')}` });
    for (const f of readdirSync(MIGRATIONS).sort()) await c.executeMultiple(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
    await c.execute("INSERT INTO seed_removed (id) VALUES ('osm-n9')");
    const rows1 = [
      ['osm-n1', 'Cami', 'cami', 'Ankara', 'Çankaya', 39.9, 32.8, null],
      ['osm-n2', "Hacı Bayram-ı Veli'nin Camii", 'cami', 'Ankara', 'Altındağ', 39.94, 32.86, { url: 'https://upload.wikimedia.org/x.jpg', page: 'p', license: 'CC0' }],
      ['osm-n3', 'Starbucks', 'kafe', 'İzmir', 'Konak', 38.4, 27.1, null],
      ['osm-n9', 'Silinmiş', 'cami', 'İzmir', 'Konak', 38.41, 27.11, null],
    ];
    await c.executeMultiple(osmSyncSql(file(dir, rows1), 'h1'));
    const ids = async () => (await c.execute("SELECT id FROM places WHERE source = 'osm' ORDER BY id")).rows.map((r) => r.id);
    assert.deepEqual(await ids(), ['osm-n1', 'osm-n2', 'osm-n3'], 'yöneticinin sildiği geri gelmez');
    assert.equal((await c.execute("SELECT name FROM places WHERE id = 'osm-n2'")).rows[0].name, "Hacı Bayram-ı Veli'nin Camii");
    assert.equal((await c.execute("SELECT value FROM settings WHERE key = 'osm_hash'")).rows[0].value, 'h1');

    // Kullanıcı oyu + yönetici düzenlemesi
    const now = new Date().toISOString();
    await c.execute({ sql: "INSERT INTO users (id, username, password_hash, created_at) VALUES (1, 'u', 'x', ?)", args: [now] });
    await c.execute({ sql: "INSERT INTO votes (place_id, user_id, cleanliness, comfort, is_paid, created_at, updated_at) VALUES ('osm-n3', 1, 4, 4, 0, ?, ?)", args: [now, now] });
    await c.execute("UPDATE places SET name = 'Yönetici Adı', updated_at = '2099-01-01' WHERE id = 'osm-n1'");

    const rows2 = [
      ['osm-n1', 'OSM Yeni Ad', 'cami', 'Ankara', 'Çankaya', 39.9, 32.8, null], // düzenlenmiş: korunur
      ['osm-n2', 'Hacı Bayram Camii', 'cami', 'Ankara', 'Altındağ', 39.95, 32.86, null], // dokunulmamış: tazelenir
      ['osm-w4', 'Yeni AVM', 'avm', 'İzmir', 'Bornova', 38.45, 27.21, null],
    ];
    const before = (await c.execute("SELECT value FROM meta WHERE key = 'places_version'")).rows[0].value;
    await c.executeMultiple(osmSyncSql(file(dir, rows2), 'h2'));
    assert.deepEqual(await ids(), ['osm-n1', 'osm-n2', 'osm-w4'], 'dosyadan çıkan silindi, yeni eklendi');
    assert.equal((await c.execute("SELECT name FROM places WHERE id = 'osm-n1'")).rows[0].name, 'Yönetici Adı');
    const n2 = (await c.execute("SELECT name, lat, photo_credit FROM places WHERE id = 'osm-n2'")).rows[0];
    assert.deepEqual([n2.name, n2.lat, n2.photo_credit], ['Hacı Bayram Camii', 39.95, null]);
    assert.equal((await c.execute('SELECT COUNT(*) AS n FROM votes')).rows[0].n, 0, 'silinen mekanın oyu da silindi');
    assert.notEqual((await c.execute("SELECT value FROM meta WHERE key = 'places_version'")).rows[0].value, before, 'liste önbelleği tazelenir');
    assert.equal((await c.execute("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'osm_keep'")).rows[0].n, 0, 'geçici tablo kaldırıldı');

    // Dosya yoksa: bütün OSM mekanları silinir
    await c.executeMultiple(osmSyncSql(null, 'none'));
    assert.deepEqual(await ids(), []);
    c.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('D1 OSM eşitlemesi: büyük dosya 100 KB altı ifadelere bölünür', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-d1osm-'));
  try {
    const rows = Array.from({ length: 3000 }, (_, i) => [`osm-n${i}`, `Uzun bir cami adı ${'x'.repeat(40)} ${i}`, 'cami', 'Ankara', 'Çankaya', 39.9 + i / 1e5, 32.8, null]);
    const sql = osmSyncSql(file(dir, rows), 'h');
    for (const stmt of sql.split(';\n')) assert.ok(Buffer.byteLength(stmt) < 100_000, `${Buffer.byteLength(stmt)} bayt`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
