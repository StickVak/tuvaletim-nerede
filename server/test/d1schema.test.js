import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { openDb } from '../db.js';
import { d1Client, openD1, splitStatements } from '../d1.js';
import { fakeD1 } from './fakeD1.js';

// migrations/ klasöründeki tüm göçler sırasıyla (wrangler d1 migrations apply gibi)
const MIGRATIONS_DIR = new URL('../../migrations/', import.meta.url);
const MIGRATION = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(f, MIGRATIONS_DIR), 'utf8')).join('\n');

async function schemaOf(client) {
  const tables = (await client.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('meta', 'sqlite_sequence') ORDER BY name")).rows.map((r) => r.name);
  const out = {};
  for (const t of tables) {
    out[t] = (await client.execute(`PRAGMA table_info(${t})`)).rows.map((r) => `${r.name} ${r.type} ${r.notnull} ${r.dflt_value} ${r.pk}`).sort();
  }
  out.indexes = (await client.execute("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name")).rows.map((r) => r.name);
  return out;
}

test('D1 göçü (migrations/0001_init.sql) Node tarafındaki şemayla aynı tablo, sütun ve indeksleri kurar', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-d1-'));
  try {
    const node = await openDb(join(dir, 'node.db'));
    const d1 = createClient({ url: `file:${join(dir, 'd1.db')}` });
    await d1.executeMultiple(MIGRATION);
    assert.deepEqual(await schemaOf(d1), await schemaOf(node.client));
    // Göç tekrar uygulanabilir (Turso'dan aktarılmış veritabanında da IF NOT EXISTS ile çalışır)
    await d1.executeMultiple(MIGRATION);
    node.close();
    d1.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('D1: places tablosundaki her değişiklik ortak önbellek sürümünü artırır', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-d1-'));
  try {
    const client = createClient({ url: `file:${join(dir, 'd1.db')}` });
    await client.executeMultiple(MIGRATION);
    const db = openD1(fakeD1(client));
    const v0 = await db.placesVersion();
    const now = new Date().toISOString();
    await db.run("INSERT INTO places (id, name, category, lat, lng, created_at, updated_at) VALUES ('p1', 'A', 'avm', 38, 27, ?, ?)", [now, now]);
    const v1 = await db.placesVersion();
    assert.notEqual(v1, v0);
    // Oy gibi başka tablolara yazmak sürümü değiştirmez (mekan listesi önbelleği yeniden okunmaz)
    await db.run('INSERT INTO seed_removed (id) VALUES (?)', ['x']);
    assert.equal(await db.placesVersion(), v1);
    // Başka bir yalıtımın (ayrı bağlantı) yaptığı değişiklik de görülür
    const other = openD1(fakeD1(createClient({ url: `file:${join(dir, 'd1.db')}` })));
    await other.run("UPDATE places SET name = 'B' WHERE id = 'p1'");
    assert.notEqual(await db.placesVersion(), v1);
    assert.equal(db.url, 'd1:DB');
    client.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('D1 uyarlayıcısı: libSQL sonuç biçimi, toplu işlem ve çoklu ifade', async () => {
  const client = createClient({ url: ':memory:' });
  const c = d1Client(fakeD1(client));
  await c.executeMultiple('-- açıklama; noktalı virgüllü\nCREATE TABLE t (id INTEGER PRIMARY KEY, a TEXT);\nCREATE INDEX t_a ON t(a);');
  const ins = await c.execute({ sql: 'INSERT INTO t (a) VALUES (?)', args: ['x'] });
  assert.equal(ins.rowsAffected, 1);
  assert.equal(ins.lastInsertRowid, 1);
  const [, sel] = await c.batch([{ sql: 'INSERT INTO t (a) VALUES (?)', args: ['y'] }, { sql: 'SELECT id, a FROM t ORDER BY id', args: [] }]);
  assert.deepEqual(sel.columns, ['id', 'a']);
  assert.deepEqual(sel.rows, [[1, 'x'], [2, 'y']]);
  assert.deepEqual(await c.batch([]), []);
  assert.deepEqual(splitStatements('-- x;y\nSELECT 1;\n\nSELECT 2;'), ['SELECT 1', 'SELECT 2']);
});
