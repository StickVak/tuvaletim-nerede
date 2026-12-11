/**
 * Testler için Cloudflare D1 taklidi: yerel libSQL dosyası üzerinde D1'in prepare/bind/all/batch arayüzü.
 * D1 gibi sonuçlar nesne olarak döner (aynı adlı sütunlar birleşir) ve yabancı anahtarlar hep açıktır.
 * TEST_DB=d1 ile tüm API testleri server/d1.js uyarlayıcısı üzerinden çalışır (npm test ikisini de çalıştırır).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { openDb } from '../db.js';
import { openD1 } from '../d1.js';

// migrations/ klasöründeki tüm göçler sırasıyla (wrangler d1 migrations apply gibi)
const MIGRATIONS_DIR = new URL('../../migrations/', import.meta.url);
const MIGRATION = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(f, MIGRATIONS_DIR), 'utf8')).join('\n');

function toD1(rs) {
  return {
    results: rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]]))),
    meta: { changes: rs.rowsAffected, last_row_id: rs.lastInsertRowid === undefined ? 0 : Number(rs.lastInsertRowid) },
  };
}

export function fakeD1(client) {
  const prepare = (sql) => ({
    sql,
    args: [],
    bind(...args) {
      if (args.some((a) => a === undefined)) throw new Error('D1_TYPE_ERROR: undefined bağlanamaz');
      return { ...this, args };
    },
    async all() {
      return toD1(await client.execute({ sql: this.sql, args: this.args }));
    },
  });
  return {
    prepare,
    async batch(stmts) {
      return (await client.batch(stmts.map((s) => ({ sql: s.sql, args: s.args })), 'write')).map(toD1);
    },
  };
}

/**
 * Node şemasıyla kurulup seed'lenen veritabanına D1 göçü uygulanır (meta tablosu + tetikleyiciler), sonra D1
 * uyarlayıcısıyla açılır.
 */
export async function d1TestDb(path, seedFile) {
  const boot = await openDb(path, { seedFile });
  await boot.client.executeMultiple(MIGRATION);
  boot.close();
  const client = createClient({ url: `file:${path}` });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = openD1(fakeD1(client));
  return db;
}
